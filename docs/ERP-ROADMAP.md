# ERP delivery roadmap

- Cashbook bank receipts/payments with double-entry journals and an unreconciled register.
- Bank statement line capture and matching by bank account, direction and exact amount.

## Foundation branch
- React/Vite staff workspace and Express API.
- JWT login and API-side role checks.
- MongoDB models for users, accounts, customers, suppliers, invoices, receipts, supplier bills, payment vouchers, journals and audit events.
- Starter chart of accounts and first administrator seed script.
- Customer/supplier registers and draft document entry.
- Invoice posting with balanced double-entry journals and invoice paid-balance tracking.
- Receipt allocation to a selected invoice, partial/full settlement status, currency checks and overpayment prevention.
- Supplier bill posting to expense and AP control accounts.
- Payment voucher submission, maker-checker approval, bill matching and controlled payment execution with a cash/bank-to-AP journal.
- Bank cashbook receipts and payments with double-entry journals.
- Bank statement line capture and exact-match reconciliation by bank account, direction and amount.
- Currency-aware trial balance generated from posted journal lines.
- Income statement and balance sheet summaries by account and currency, including current-period earnings in the equity check.

## Student administration foundation
- Student register with unique admission numbers, school/level/class placement, academic year and enrolment status.
- Guardian register with contact details and student-to-guardian references.
- Academic class register for Infants (ECD A–Grade 2), Junior (Grade 3–Grade 7) and High (Form 1–Upper Six).
- Server validation for school-level combinations, class/year consistency and guardian references; audit events for new records.

## Attendance foundation
- Daily attendance register for active students with date, session (morning, afternoon or full day), status (present, absent, late or excused) and optional note.
- Class roll-call screen loads active learners, saves the whole register in one request and supports corrections without duplicate student/date/session records.
- Attendance summary by student and class with date and class filters; rates are calculated per marked session, counting present and late as attended and excluding excused sessions.
- Attendance records are linked to the student and their current academic class, with audit events and duplicate-record protection per student/date/session.

## Remaining work before production
1. Extend school fees with printable parent statements, fee concessions, instalment plans, arrears follow-up and parent portal access.
2. Extend accounts receivable: multi-invoice receipt allocation, credit notes, refunds, customer statements and ageing reports.
3. Extend accounts payable: AP payment batches, supplier statements, remittance advice and supplier ageing.
4. Extend bank reconciliation with statement opening/closing balances, bulk CSV import, unmatched-item reports and reconciliation sign-off.
5. Extend budgets with commitments, cost-centre reporting and budget-versus-actual variance reports.
6. Add printable PDF invoices, official sequential receipts, payment vouchers and statements.
7. Add accounting periods, controlled period close, reversal journals, exchange-rate tables and functional-currency reporting.
8. Add procurement, purchase orders, goods received, stores, stock control and fixed assets.
9. Extend attendance with class roll-call entry, attendance summaries, absence alerts, printable registers and parent notifications.
10. Integrate admissions and student records with a controlled applicant-to-student conversion.
11. Add automated unit/integration tests, backups, restore drills, security review and Finance UAT.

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


## School fees foundation
- Fee structures by school, grade/form, academic year, currency, amount and approved income account.
- Student billing creates a draft invoice against the linked parent/customer account, retaining student admission number and name.
- Student fee register uses existing invoice paid balances and receipt allocations.
- Student fee statements show billed, paid, outstanding and overdue balances, with totals grouped separately by currency.
- Bulk fee billing provides an eligibility preview and creates draft invoices only; students without parent/customer accounts and students already billed for that fee structure are excluded.
- Student fee invoices retain their fee-structure reference and a unique student/fee-structure index prevents repeat billing.
- Student must be linked to a parent/customer account before fee billing; billing does not automatically post the invoice.
- Fee invoices are posted through the existing invoice approval/posting flow; receipts use the existing invoice allocation process.

## Human Resources and Payroll foundation
- Employee register with unique employee numbers, employment type/status, department, optional position, hire date, monthly basic salary, currency and payroll expense account.
- Department and job-position registers.
- Configurable earning and deduction components linked to approved ledger accounts; each employee can be assigned fixed monthly pay items.
- Monthly payroll run snapshots active employees by currency, calculates basic pay, configured earnings, deductions, gross and net totals.
- Payroll runs require maker-checker approval; the creator cannot approve their own run.
- Posting an approved payroll creates a balanced, immutable general-ledger journal: salary/earning expense debits, deduction-liability credits and net-payable credit.
- Payroll roles include HR Manager and Payroll Clerk; posting remains restricted to authorised finance roles.
- No statutory tax, pension, NSSA, medical aid, garnishment or other rates are assumed or hard-coded. Finance must validate current Zimbabwe statutory rules and configure approved deductions before live payroll.
- Payroll payment execution, payslip PDF generation, leave management, timesheets, employee self-service and statutory filing remain subsequent phases.


## HR & Payroll: next-stage operations
- Employee history register: append-only records for salary changes, promotions, department/position transfers, contract/status changes, training and notes. These entries are audit history; they do not silently modify the employee master record.
- Leave requests for annual, sick, maternity, paternity, compassionate, unpaid and other leave, with date validation, overlap prevention and maker-checker decisions.
- Browser-printable payslips for posted payroll runs, with basic salary, configured earnings, gross pay, deductions and net pay.
- Payroll payment batches created from a posted payroll run, using one selected active bank account and the payroll payable control account.
- Payment batch approval prevents the creator from approving their own batch. Execution posts a balanced debit to payroll payable and credit to bank, records a cashbook/bank transaction, and marks the payroll run paid.
- Leave is not automatically deducted from salary or used to pro-rate pay. Leave balances, statutory entitlements and payroll effects require approved HR policy configuration.
- Payment batch currently represents a single bank-account settlement for the full net payroll. Individual employee bank transfer execution and bank file export are future enhancements.
- Payslips are printable in the browser; downloadable PDF generation and employee self-service delivery remain future enhancements.
