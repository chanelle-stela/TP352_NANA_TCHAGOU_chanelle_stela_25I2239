/**
 * ╔══════════════════════════════════════════════════════════════════╗
 * ║       BANKING TRANSACTION MANAGEMENT API  —  v2.0.0             ║
 * ║       CRUD COMPLET : Users · Accounts · Transactions            ║
 * ║       Node.js + Express + In-Memory Store                       ║
 * ╚══════════════════════════════════════════════════════════════════╝
 *
 *  AUTH  →  Header :  x-api-key: BANK_SECRET_KEY_2024
 *  BASE  →  /api/v1
 *
 *  ┌─────────────┬────────┬──────────────────────────────────────┐
 *  │ Entité      │ Routes │ Opérations                           │
 *  ├─────────────┼────────┼──────────────────────────────────────┤
 *  │ Users       │   5    │ Create · List · Read · Update · Delete│
 *  │ Accounts    │   7    │ Create · List · Read · Update · Delete│
 *  │             │        │ + Balance · Statement                 │
 *  │ Transactions│   5    │ Create · List · Read · Cancel · Delete│
 *  └─────────────┴────────┴──────────────────────────────────────┘
 */

'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

// ══════════════════════════════════════════════════════
//  IN-MEMORY DATABASE
// ══════════════════════════════════════════════════════
const db = {
  users:        [],
  accounts:     [],
  transactions: [],
};

// ══════════════════════════════════════════════════════
//  CONSTANTES MÉTIER
// ══════════════════════════════════════════════════════
const ROLES         = ['CLIENT', 'AGENT', 'ADMIN'];
const USER_STATUSES = ['ACTIVE', 'SUSPENDED', 'DELETED'];
const ACC_TYPES     = ['COURANT', 'EPARGNE', 'ENTREPRISE'];
const ACC_STATUSES  = ['ACTIVE', 'SUSPENDED', 'CLOSED'];
const TXN_TYPES     = ['DEPOT', 'RETRAIT', 'VIREMENT'];
const TXN_STATUSES  = ['PENDING', 'COMPLETED', 'CANCELLED', 'FAILED'];
const CURRENCIES    = ['XOF', 'EUR', 'USD', 'GBP'];

// ══════════════════════════════════════════════════════
//  UTILITAIRES
// ══════════════════════════════════════════════════════

/** Wrap async route handlers pour capturer les erreurs */
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/** Réponse succès standardisée */
const ok = (res, data, code = 200) =>
  res.status(code).json({
    success:   true,
    data,
    timestamp: new Date().toISOString(),
  });

/** Réponse erreur standardisée */
const fail = (res, message, code = 400) =>
  res.status(code).json({
    success:   false,
    error:     message,
    timestamp: new Date().toISOString(),
  });

/** Vérifie la présence de champs obligatoires */
const requireFields = (fields, body) => {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || body[f] === '');
  return missing.length ? `Champs obligatoires manquants : ${missing.join(', ')}` : null;
};

/** Génère un numéro de compte unique */
const genAccountNumber = () => `BK-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

/** Génère une référence de transaction unique */
const genTxnRef = () => `TXN-${Date.now()}-${Math.floor(Math.random() * 9999)}`;

/** Pagination helper */
const paginate = (array, page, limit) => {
  const p     = Math.max(1, Number(page));
  const l     = Math.min(100, Math.max(1, Number(limit)));
  const total = array.length;
  const data  = array.slice((p - 1) * l, p * l);
  return { data, pagination: { total, page: p, limit: l, totalPages: Math.ceil(total / l) } };
};

// ══════════════════════════════════════════════════════
//  MIDDLEWARE — AUTHENTIFICATION
// ══════════════════════════════════════════════════════
const requireAuth = (req, res, next) => {
  const key = req.headers['x-api-key'];
  if (!key || key !== 'BANK_SECRET_KEY_2024') {
    return fail(res, 'Non autorisé — header x-api-key requis', 401);
  }
  next();
};

// ══════════════════════════════════════════════════════
//  MIDDLEWARE — VALIDATION ENUM
// ══════════════════════════════════════════════════════
const checkEnum = (value, allowed, field) =>
  value && !allowed.includes(value.toUpperCase())
    ? `Valeur invalide pour '${field}' : ${value}. Valeurs acceptées : ${allowed.join(', ')}`
    : null;


// ╔══════════════════════════════════════════════════════╗
// ║              CONTROLLER — USERS                      ║
// ╚══════════════════════════════════════════════════════╝

const UserController = {

  // ──────────────────────────────────
  // CREATE   POST /api/v1/users
  // ──────────────────────────────────
  create: asyncHandler(async (req, res) => {
    // 1. Validation champs obligatoires
    const err = requireFields(['firstName', 'lastName', 'email', 'phone'], req.body);
    if (err) return fail(res, err, 400);

    const { firstName, lastName, email, phone, role = 'CLIENT', address = '' } = req.body;

    // 2. Validation du rôle
    const roleErr = checkEnum(role, ROLES, 'role');
    if (roleErr) return fail(res, roleErr, 400);

    // 3. Validation format email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return fail(res, 'Format email invalide', 400);

    // 4. Unicité de l'email
    if (db.users.find((u) => u.email === email.toLowerCase())) {
      return fail(res, `Email '${email}' déjà enregistré dans le système`, 409);
    }

    // 5. Création
    const user = {
      id:        uuidv4(),
      firstName: firstName.trim(),
      lastName:  lastName.trim(),
      email:     email.toLowerCase().trim(),
      phone:     phone.trim(),
      address:   address.trim(),
      role:      role.toUpperCase(),
      status:    'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.users.push(user);

    // 6. Création automatique d'un compte COURANT pour les clients
    let account = null;
    if (user.role === 'CLIENT') {
      account = {
        id:            uuidv4(),
        userId:        user.id,
        accountNumber: genAccountNumber(),
        type:          'COURANT',
        balance:       0,
        currency:      'XOF',
        status:        'ACTIVE',
        createdAt:     new Date().toISOString(),
        updatedAt:     new Date().toISOString(),
      };
      db.accounts.push(account);
    }

    return ok(res, account ? { user, account } : { user }, 201);
  }),

  // ──────────────────────────────────
  // LIST     GET /api/v1/users
  // ──────────────────────────────────
  list: asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, role, status, search } = req.query;

    let users = [...db.users];

    if (role)   users = users.filter((u) => u.role   === role.toUpperCase());
    if (status) users = users.filter((u) => u.status === status.toUpperCase());
    if (search) {
      const q = search.toLowerCase();
      users = users.filter((u) =>
        u.firstName.toLowerCase().includes(q) ||
        u.lastName.toLowerCase().includes(q)  ||
        u.email.toLowerCase().includes(q)
      );
    }

    // Tri par date décroissante
    users.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const { data, pagination } = paginate(users, page, limit);
    return ok(res, { users: data, pagination });
  }),

  // ──────────────────────────────────
  // READ     GET /api/v1/users/:id
  // ──────────────────────────────────
  getById: asyncHandler(async (req, res) => {
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) return fail(res, 'Utilisateur introuvable', 404);

    const accounts = db.accounts.filter((a) => a.userId === user.id);
    return ok(res, { user, accounts });
  }),

  // ──────────────────────────────────
  // UPDATE   PATCH /api/v1/users/:id
  // ──────────────────────────────────
  update: asyncHandler(async (req, res) => {
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return fail(res, 'Utilisateur introuvable', 404);

    const { firstName, lastName, phone, address, status } = req.body;

    // Validation statut
    if (status) {
      const statusErr = checkEnum(status, USER_STATUSES, 'status');
      if (statusErr) return fail(res, statusErr, 400);
    }

    // Champs immuables : id, email, role, createdAt
    const updates = {};
    if (firstName !== undefined) updates.firstName = firstName.trim();
    if (lastName  !== undefined) updates.lastName  = lastName.trim();
    if (phone     !== undefined) updates.phone     = phone.trim();
    if (address   !== undefined) updates.address   = address.trim();
    if (status    !== undefined) updates.status    = status.toUpperCase();

    if (Object.keys(updates).length === 0) {
      return fail(res, 'Aucun champ modifiable fourni', 400);
    }

    db.users[idx] = { ...db.users[idx], ...updates, updatedAt: new Date().toISOString() };
    return ok(res, { user: db.users[idx] });
  }),

  // ──────────────────────────────────
  // DELETE   DELETE /api/v1/users/:id  (soft delete)
  // ──────────────────────────────────
  delete: asyncHandler(async (req, res) => {
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return fail(res, 'Utilisateur introuvable', 404);

    if (db.users[idx].status === 'DELETED') {
      return fail(res, 'Utilisateur déjà supprimé', 409);
    }

    db.users[idx].status    = 'DELETED';
    db.users[idx].updatedAt = new Date().toISOString();

    // Suspension automatique des comptes associés
    db.accounts
      .filter((a) => a.userId === db.users[idx].id && a.status === 'ACTIVE')
      .forEach((a) => { a.status = 'SUSPENDED'; a.updatedAt = new Date().toISOString(); });

    return ok(res, { message: 'Utilisateur désactivé avec succès', userId: db.users[idx].id });
  }),
};


// ╔══════════════════════════════════════════════════════╗
// ║              CONTROLLER — ACCOUNTS                   ║
// ╚══════════════════════════════════════════════════════╝

const AccountController = {

  // ──────────────────────────────────
  // CREATE   POST /api/v1/accounts
  // ──────────────────────────────────
  create: asyncHandler(async (req, res) => {
    const err = requireFields(['userId', 'type'], req.body);
    if (err) return fail(res, err, 400);

    const { userId, type, currency = 'XOF', initialBalance = 0 } = req.body;

    // Vérifier que l'utilisateur existe et est actif
    const user = db.users.find((u) => u.id === userId && u.status === 'ACTIVE');
    if (!user) return fail(res, 'Utilisateur introuvable ou inactif', 404);

    // Validation type et devise
    const typeErr     = checkEnum(type, ACC_TYPES, 'type');
    const currencyErr = checkEnum(currency, CURRENCIES, 'currency');
    if (typeErr)     return fail(res, typeErr, 400);
    if (currencyErr) return fail(res, currencyErr, 400);

    // Solde initial positif
    if (Number(initialBalance) < 0) return fail(res, 'Le solde initial ne peut pas être négatif', 400);

    const account = {
      id:            uuidv4(),
      userId,
      accountNumber: genAccountNumber(),
      type:          type.toUpperCase(),
      balance:       Number(initialBalance),
      currency:      currency.toUpperCase(),
      status:        'ACTIVE',
      createdAt:     new Date().toISOString(),
      updatedAt:     new Date().toISOString(),
    };
    db.accounts.push(account);

    return ok(res, { account }, 201);
  }),

  // ──────────────────────────────────
  // LIST     GET /api/v1/accounts
  // ──────────────────────────────────
  list: asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, userId, type, status, currency } = req.query;

    let accounts = [...db.accounts];

    if (userId)   accounts = accounts.filter((a) => a.userId   === userId);
    if (type)     accounts = accounts.filter((a) => a.type     === type.toUpperCase());
    if (status)   accounts = accounts.filter((a) => a.status   === status.toUpperCase());
    if (currency) accounts = accounts.filter((a) => a.currency === currency.toUpperCase());

    accounts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const { data, pagination } = paginate(accounts, page, limit);
    return ok(res, { accounts: data, pagination });
  }),

  // ──────────────────────────────────
  // READ     GET /api/v1/accounts/:id
  // ──────────────────────────────────
  getById: asyncHandler(async (req, res) => {
    const account = db.accounts.find((a) => a.id === req.params.id);
    if (!account) return fail(res, 'Compte bancaire introuvable', 404);

    const owner = db.users.find((u) => u.id === account.userId);
    return ok(res, { account, owner: owner || null });
  }),

  // ──────────────────────────────────
  // BALANCE  GET /api/v1/accounts/:id/balance
  // ──────────────────────────────────
  getBalance: asyncHandler(async (req, res) => {
    const account = db.accounts.find((a) => a.id === req.params.id);
    if (!account) return fail(res, 'Compte bancaire introuvable', 404);

    return ok(res, {
      accountNumber: account.accountNumber,
      balance:       account.balance,
      currency:      account.currency,
      status:        account.status,
      asOf:          new Date().toISOString(),
    });
  }),

  // ──────────────────────────────────
  // STATEMENT  GET /api/v1/accounts/:id/statement
  // ──────────────────────────────────
  getStatement: asyncHandler(async (req, res) => {
    const account = db.accounts.find((a) => a.id === req.params.id);
    if (!account) return fail(res, 'Compte bancaire introuvable', 404);

    const { dateFrom, dateTo, page = 1, limit = 50 } = req.query;

    let txns = db.transactions.filter(
      (t) => t.fromAccountId === req.params.id || t.toAccountId === req.params.id
    );

    if (dateFrom) txns = txns.filter((t) => new Date(t.createdAt) >= new Date(dateFrom));
    if (dateTo)   txns = txns.filter((t) => new Date(t.createdAt) <= new Date(dateTo));

    txns.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const totalCredit = txns
      .filter((t) => t.toAccountId === req.params.id && t.status === 'COMPLETED')
      .reduce((s, t) => s + t.amount, 0);

    const totalDebit = txns
      .filter((t) => t.fromAccountId === req.params.id && t.status === 'COMPLETED')
      .reduce((s, t) => s + t.amount, 0);

    const { data, pagination } = paginate(txns, page, limit);

    return ok(res, {
      account,
      summary:         { totalCredit, totalDebit, soldeNet: totalCredit - totalDebit },
      transactions:    data,
      totalOperations: txns.length,
      pagination,
    });
  }),

  // ──────────────────────────────────
  // UPDATE   PATCH /api/v1/accounts/:id
  // ──────────────────────────────────
  update: asyncHandler(async (req, res) => {
    const idx = db.accounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return fail(res, 'Compte bancaire introuvable', 404);

    const { type, currency, status } = req.body;

    // Validation enums
    if (type)     { const e = checkEnum(type, ACC_TYPES, 'type');          if (e) return fail(res, e, 400); }
    if (currency) { const e = checkEnum(currency, CURRENCIES, 'currency'); if (e) return fail(res, e, 400); }
    if (status)   { const e = checkEnum(status, ACC_STATUSES, 'status');   if (e) return fail(res, e, 400); }

    // Interdire la réouverture d'un compte CLOSED
    if (db.accounts[idx].status === 'CLOSED') {
      return fail(res, 'Impossible de modifier un compte clôturé', 409);
    }

    const updates = {};
    if (type)     updates.type     = type.toUpperCase();
    if (currency) updates.currency = currency.toUpperCase();
    if (status)   updates.status   = status.toUpperCase();

    if (Object.keys(updates).length === 0) return fail(res, 'Aucun champ modifiable fourni', 400);

    db.accounts[idx] = { ...db.accounts[idx], ...updates, updatedAt: new Date().toISOString() };
    return ok(res, { account: db.accounts[idx] });
  }),

  // ──────────────────────────────────
  // DELETE   DELETE /api/v1/accounts/:id  (clôture)
  // ──────────────────────────────────
  delete: asyncHandler(async (req, res) => {
    const idx = db.accounts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return fail(res, 'Compte bancaire introuvable', 404);

    if (db.accounts[idx].status === 'CLOSED') {
      return fail(res, 'Compte déjà clôturé', 409);
    }

    // Refuser la clôture si solde non nul
    if (db.accounts[idx].balance !== 0) {
      return fail(res, `Impossible de clôturer un compte avec un solde non nul (${db.accounts[idx].balance} ${db.accounts[idx].currency})`, 422);
    }

    db.accounts[idx].status    = 'CLOSED';
    db.accounts[idx].updatedAt = new Date().toISOString();

    return ok(res, {
      message:   'Compte clôturé avec succès',
      accountId: db.accounts[idx].id,
      accountNumber: db.accounts[idx].accountNumber,
    });
  }),
};


// ╔══════════════════════════════════════════════════════╗
// ║              CONTROLLER — TRANSACTIONS               ║
// ╚══════════════════════════════════════════════════════╝

const TransactionController = {

  // ──────────────────────────────────
  // CREATE   POST /api/v1/transactions
  // ──────────────────────────────────
  create: asyncHandler(async (req, res) => {
    // 1. Champs obligatoires
    const err = requireFields(['type', 'amount', 'fromAccountId'], req.body);
    if (err) return fail(res, err, 400);

    const { type, amount, fromAccountId, toAccountId, description = '', currency = 'XOF' } = req.body;

    // 2. Validation type
    const typeErr = checkEnum(type, TXN_TYPES, 'type');
    if (typeErr) return fail(res, typeErr, 400);

    // 3. Montant positif
    if (Number(amount) <= 0) return fail(res, 'Le montant doit être strictement positif', 400);

    // 4. Devise
    const currencyErr = checkEnum(currency, CURRENCIES, 'currency');
    if (currencyErr) return fail(res, currencyErr, 400);

    // 5. Compte source actif
    const fromAccount = db.accounts.find((a) => a.id === fromAccountId && a.status === 'ACTIVE');
    if (!fromAccount) return fail(res, 'Compte source introuvable ou inactif', 404);

    // 6. Contrôle de solde pour RETRAIT / VIREMENT
    if (['RETRAIT', 'VIREMENT'].includes(type.toUpperCase()) && fromAccount.balance < Number(amount)) {
      return fail(res, `Solde insuffisant. Solde disponible : ${fromAccount.balance} ${fromAccount.currency}`, 422);
    }

    // 7. Compte destination pour VIREMENT
    let toAccount = null;
    if (type.toUpperCase() === 'VIREMENT') {
      if (!toAccountId) return fail(res, 'toAccountId est obligatoire pour un VIREMENT', 400);
      if (toAccountId === fromAccountId) return fail(res, 'Les comptes source et destination doivent être différents', 400);
      toAccount = db.accounts.find((a) => a.id === toAccountId && a.status === 'ACTIVE');
      if (!toAccount) return fail(res, 'Compte destination introuvable ou inactif', 404);
    }

    // 8. Appliquer le mouvement
    const t = type.toUpperCase();
    if (t === 'DEPOT')    fromAccount.balance += Number(amount);
    if (t === 'RETRAIT')  fromAccount.balance -= Number(amount);
    if (t === 'VIREMENT') {
      fromAccount.balance -= Number(amount);
      toAccount.balance   += Number(amount);
    }
    fromAccount.updatedAt = new Date().toISOString();
    if (toAccount) toAccount.updatedAt = new Date().toISOString();

    // 9. Enregistrer la transaction
    const transaction = {
      id:            uuidv4(),
      reference:     genTxnRef(),
      type:          t,
      amount:        Number(amount),
      currency:      currency.toUpperCase(),
      fromAccountId,
      toAccountId:   toAccountId || null,
      description:   description.trim(),
      status:        'COMPLETED',
      balanceAfter:  fromAccount.balance,
      createdAt:     new Date().toISOString(),
      updatedAt:     new Date().toISOString(),
    };
    db.transactions.push(transaction);

    return ok(res, { transaction, fromAccount }, 201);
  }),

  // ──────────────────────────────────
  // LIST     GET /api/v1/transactions
  // ──────────────────────────────────
  list: asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, type, status, accountId, dateFrom, dateTo, minAmount, maxAmount } = req.query;

    let txns = [...db.transactions];

    if (type)      txns = txns.filter((t) => t.type   === type.toUpperCase());
    if (status)    txns = txns.filter((t) => t.status === status.toUpperCase());
    if (accountId) txns = txns.filter((t) => t.fromAccountId === accountId || t.toAccountId === accountId);
    if (dateFrom)  txns = txns.filter((t) => new Date(t.createdAt) >= new Date(dateFrom));
    if (dateTo)    txns = txns.filter((t) => new Date(t.createdAt) <= new Date(dateTo));
    if (minAmount) txns = txns.filter((t) => t.amount >= Number(minAmount));
    if (maxAmount) txns = txns.filter((t) => t.amount <= Number(maxAmount));

    txns.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const { data, pagination } = paginate(txns, page, limit);
    return ok(res, { transactions: data, pagination });
  }),

  // ──────────────────────────────────
  // READ     GET /api/v1/transactions/:id
  // ──────────────────────────────────
  getById: asyncHandler(async (req, res) => {
    const txn = db.transactions.find((t) => t.id === req.params.id);
    if (!txn) return fail(res, 'Transaction introuvable', 404);

    const fromAccount = db.accounts.find((a) => a.id === txn.fromAccountId) || null;
    const toAccount   = txn.toAccountId ? db.accounts.find((a) => a.id === txn.toAccountId) || null : null;

    return ok(res, { transaction: txn, fromAccount, toAccount });
  }),

  // ──────────────────────────────────
  // CANCEL   PATCH /api/v1/transactions/:id/cancel
  // ──────────────────────────────────
  cancel: asyncHandler(async (req, res) => {
    const idx = db.transactions.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return fail(res, 'Transaction introuvable', 404);

    const txn = db.transactions[idx];

    // Seules les transactions COMPLETED peuvent être annulées
    if (txn.status !== 'COMPLETED') {
      return fail(res, `Impossible d'annuler une transaction avec le statut '${txn.status}'`, 409);
    }

    // Vérifier que les comptes existent encore et sont actifs
    const fromAccount = db.accounts.find((a) => a.id === txn.fromAccountId && a.status === 'ACTIVE');
    if (!fromAccount) return fail(res, 'Compte source introuvable ou inactif — annulation impossible', 422);

    // Inversion du mouvement
    const t = txn.type;
    if (t === 'DEPOT')   fromAccount.balance -= txn.amount;
    if (t === 'RETRAIT') fromAccount.balance += txn.amount;
    if (t === 'VIREMENT') {
      const toAccount = db.accounts.find((a) => a.id === txn.toAccountId && a.status === 'ACTIVE');
      if (!toAccount) return fail(res, 'Compte destination introuvable ou inactif — annulation impossible', 422);
      fromAccount.balance += txn.amount;
      toAccount.balance   -= txn.amount;
      toAccount.updatedAt  = new Date().toISOString();
    }
    fromAccount.updatedAt = new Date().toISOString();

    db.transactions[idx].status    = 'CANCELLED';
    db.transactions[idx].updatedAt = new Date().toISOString();

    return ok(res, {
      message:     'Transaction annulée avec succès',
      transaction: db.transactions[idx],
      fromAccount,
    });
  }),

  // ──────────────────────────────────
  // DELETE   DELETE /api/v1/transactions/:id  (soft delete — archivage)
  // ──────────────────────────────────
  delete: asyncHandler(async (req, res) => {
    const idx = db.transactions.findIndex((t) => t.id === req.params.id);
    if (idx === -1) return fail(res, 'Transaction introuvable', 404);

    // Seules les transactions CANCELLED ou FAILED peuvent être supprimées
    if (!['CANCELLED', 'FAILED'].includes(db.transactions[idx].status)) {
      return fail(
        res,
        `Impossible de supprimer une transaction avec le statut '${db.transactions[idx].status}'. Annulez-la d'abord.`,
        409
      );
    }

    db.transactions[idx].status    = 'ARCHIVED';
    db.transactions[idx].updatedAt = new Date().toISOString();

    return ok(res, {
      message:       'Transaction archivée avec succès',
      transactionId: db.transactions[idx].id,
      reference:     db.transactions[idx].reference,
    });
  }),
};


// ══════════════════════════════════════════════════════
//  ROUTES
// ══════════════════════════════════════════════════════

const router = express.Router();

// ── Health (public) ──────────────────────────────────
app.get('/health', (req, res) =>
  res.json({ status: 'OK', service: 'Banking API', version: '2.0.0', uptime: process.uptime() })
);

// ── USERS ────────────────────────────────────────────
router.post  ('/users',          requireAuth, UserController.create);   // CREATE
router.get   ('/users',          requireAuth, UserController.list);     // LIST
router.get   ('/users/:id',      requireAuth, UserController.getById);  // READ
router.patch ('/users/:id',      requireAuth, UserController.update);   // UPDATE
router.delete('/users/:id',      requireAuth, UserController.delete);   // DELETE

// ── ACCOUNTS ─────────────────────────────────────────
router.post  ('/accounts',                    requireAuth, AccountController.create);       // CREATE
router.get   ('/accounts',                    requireAuth, AccountController.list);         // LIST
router.get   ('/accounts/:id',                requireAuth, AccountController.getById);      // READ
router.get   ('/accounts/:id/balance',        requireAuth, AccountController.getBalance);   // BALANCE
router.get   ('/accounts/:id/statement',      requireAuth, AccountController.getStatement); // STATEMENT
router.patch ('/accounts/:id',                requireAuth, AccountController.update);       // UPDATE
router.delete('/accounts/:id',                requireAuth, AccountController.delete);       // DELETE (clôture)

// ── TRANSACTIONS ──────────────────────────────────────
router.post  ('/transactions',                requireAuth, TransactionController.create);   // CREATE
router.get   ('/transactions',                requireAuth, TransactionController.list);     // LIST
router.get   ('/transactions/:id',            requireAuth, TransactionController.getById);  // READ
router.patch ('/transactions/:id/cancel',     requireAuth, TransactionController.cancel);   // CANCEL
router.delete('/transactions/:id',            requireAuth, TransactionController.delete);   // DELETE (archivage)

app.use('/api/v1', router);

// ── Global error handler ─────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[ERROR]', err.message);
  fail(res, err.message || 'Erreur interne du serveur', 500);
});

// ── 404 handler ──────────────────────────────────────
app.use((req, res) => fail(res, `Route '${req.method} ${req.path}' introuvable`, 404));

// ══════════════════════════════════════════════════════
//  DÉMARRAGE
// ══════════════════════════════════════════════════════
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════╗');
  console.log('║   🏦  Banking API  v2.0.0  — DÉMARRÉ    ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log(`\n  URL  →  http://localhost:${PORT}/api/v1`);
  console.log(`  Auth →  x-api-key: BANK_SECRET_KEY_2024`);
  console.log('\n  Routes disponibles :');
  console.log('  POST   /api/v1/users');
  console.log('  GET    /api/v1/users');
  console.log('  GET    /api/v1/users/:id');
  console.log('  PATCH  /api/v1/users/:id');
  console.log('  DELETE /api/v1/users/:id');
  console.log('  ─────────────────────────────────────────');
  console.log('  POST   /api/v1/accounts');
  console.log('  GET    /api/v1/accounts');
  console.log('  GET    /api/v1/accounts/:id');
  console.log('  GET    /api/v1/accounts/:id/balance');
  console.log('  GET    /api/v1/accounts/:id/statement');
  console.log('  PATCH  /api/v1/accounts/:id');
  console.log('  DELETE /api/v1/accounts/:id');
  console.log('  ─────────────────────────────────────────');
  console.log('  POST   /api/v1/transactions');
  console.log('  GET    /api/v1/transactions');
  console.log('  GET    /api/v1/transactions/:id');
  console.log('  PATCH  /api/v1/transactions/:id/cancel');
  console.log('  DELETE /api/v1/transactions/:id\n');
});

module.exports = app;
