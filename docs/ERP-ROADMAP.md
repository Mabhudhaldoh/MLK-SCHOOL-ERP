# ERP delivery roadmap

## Foundation branch
- React/Vite staff workspace and Express API.
- JWT login and API-side role checks.
- MongoDB models for users, accounts, customers, suppliers, invoices, receipts, supplier bills, payment vouchers, journals and audit events.
- Starter chart of accounts and first administrator seed script.
- Customer/supplier registers and draft document entry.
- Explicit invoice posting and receipt posting with balanced double-entry journals.
- Payment voucher submission and maker-checker approval.

## Remaining work before production
1. Complete accounts receivable: receipt allocation to one or more invoices, invoice balance calculations, credit notes, refunds, statements and ageing.
2. Complete accounts payable: supplier bill posting, AP batches, voucher-to-bill matching, payment execution, supplier balances and remittances.
3. Add bank/cashbook transactions and bank reconciliation.
4. Add configurable budgets, department/cost-centre resource allocations, commitments, approvals and variance reports.
5. Add printable PDF invoices, official sequential receipts, payment vouchers and statements.
6. Add accounting periods, controlled period close, reversal journals, exchange-rate tables and functional-currency reporting.
7. Add procurement, purchase orders, goods received, stores, stock control and fixed assets.
8. Integrate admissions and student records with a controlled applicant-to-student conversion.
9. Add automated unit/integration tests, backups, restore drills, security review and Finance UAT.

## Finance decisions required
- Functional/reporting currency and permitted transaction currencies.
- Approved chart of accounts and opening trial balance.
- Fiscal year and period dates.
- Zimbabwe tax/VAT and fiscalisation requirements.
- Invoice/receipt numbering policy.
- Bank accounts and accepted payment methods.
- Approval limits, approval chain and role holders.
- Department/cost-centre structure and budget ownership.

Do not use the starter chart of accounts for live posting until the school's accountant approves it. No production balances, tax rates, exchange rates or statutory payroll rules are assumed by this application.
