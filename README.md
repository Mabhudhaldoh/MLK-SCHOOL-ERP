# MLK School ERP

Dedicated ERP application for Martin Luther King Jnr. Family of Schools.

## Stack
React + Vite, Express, MongoDB Atlas/Mongoose, JWT authentication.

## Local setup
1. Install Node.js 20+.
2. Copy .env.example to .env and configure MongoDB and secrets.
3. Run npm install.
4. Run npm run seed-admin to create the first administrator and starter chart of accounts.
5. Run npm run dev and open http://localhost:5173.

## Accounting controls
- Draft documents do not affect the General Ledger.
- Posting creates balanced debit/credit journals.
- Posted journals must not be edited or deleted; use reversals.
- Store money as MongoDB Decimal128, not floating-point values.
- Posting uses MongoDB transactions; use MongoDB Atlas or a replica set.
- Do not load opening balances or process live payments until the school accountant approves the chart of accounts, functional currency, fiscal year, tax setup and opening trial balance.

This is an initial development foundation, not a production-certified accounting package. Zimbabwe tax, VAT, fiscalisation, payroll and statutory reporting must be validated by the school's accountant.