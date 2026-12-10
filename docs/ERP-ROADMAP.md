# ERP delivery roadmap

- Cashbook bank receipts/payments with double-entry journals and an unreconciled register.\n- Bank statement line capture and matching by bank account, direction and exact amount.\n\n## Foundation branch
- React/Vite staff workspace and Express API.
- JWT login and API-side role checks.
- MongoDB models for users, accounts, customers, suppliers, invoices, receipts, supplier bills, payment vouchers, journals and audit events.
- Starter chart of accounts and first administrator seed script.
- Customer/supplier registers and draft document entry.
- Invoice posting with balanced double-entry journals and invoice paid-balance tracking.
- Receipt allocation to a selected invoice, partial/full settlement status, currency checks and overpayment prevention.
- Supplier bill posting to expense and AP control accounts.
- Payment voucher submission, maker-checker approval, bill matching and controlled payment execution with a cash/bank-to-AP journal.\n- Bank cashbook receipts and payments with double-entry journals.\n- Bank statement line capture and exact-match reconciliation by bank account, direction and amount.\n- Currency-aware trial balance generated from posted journal lines.\n- Income statement and balance sheet summaries by account and currency, including current-period earnings in the equity check.

## Student administration foundation\n- Student register with unique admission numbers, school/level/class placement, academic year and enrolment status.\n- Guardian register with contact details and student-to-guardian references.\n- Academic class register for Infants (ECD A–Grade 2), Junior (Grade 3–Grade 7) and High (Form 1–Upper Six).\n- Server validation for school-level combinations, class/year consistency and guardian references; audit events for new records.\n\n## Remaining work before production
1. Extend accounts receivable: multi-invoice receipt allocation, credit notes, refunds, customer statements and ageing reports.
2. Extend accounts payable: AP payment batches, supplier statements, remittance advice and supplier ageing.
3. Extend bank reconciliation with statement opening/closing balances, bulk CSV import, unmatched-item reports and reconciliation sign-off.
4. Extend budgets with commitments, cost-centre reporting and budget-versus-actual variance reports.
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
\n\n## School fees foundation\n- Fee structures by school, grade/form, academic year, currency, amount and approved income account.\n- Student billing creates a draft invoice against the linked parent/customer account, retaining student admission number and name.\n- Student fee register uses existing invoice paid balances and receipt allocations.\n- Student must be linked to a parent/customer account before fee billing; billing does not automatically post the invoice.\n