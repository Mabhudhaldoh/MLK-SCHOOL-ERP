import {Router} from "express";
import mongoose from "mongoose";
import {z} from "zod";
import {connectDB} from "../lib/db.js";
import {requireAuth,allow} from "../middleware/auth.js";
import {Account,Customer,Supplier,Invoice,Receipt,SupplierBill,PaymentVoucher,Journal,AuditEvent,Budget,ResourceAllocation,BankTransaction,BankStatementLine,Guardian,AcademicClass,Student,AttendanceRecord,FeeStructure,Department,JobPosition,Employee,SalaryComponent,PayrollRun,EmployeeHistory,LeaveRequest,PayrollPaymentBatch} from "../models/index.js";
const router=Router();
router.use(async(_q,_s,next)=>{try{await connectDB();next();}catch(e){next(e);}});
router.use(requireAuth);
const money=x=>{const s=String(x);if(!/^\d+(\.\d{1,2})?$/.test(s)||Number(s)<=0)throw new Error("Enter a positive amount with up to two decimal places.");return Number(s).toFixed(2);};
const dec=x=>mongoose.Types.Decimal128.fromString(x);
const audit=(u,action,type,id,summary,session)=>AuditEvent.create([{actorId:u._id,action,entityType:type,entityId:id,summary}],{session});

router.get("/budgets",async(_q,s,n)=>{try{s.json(await Budget.find({active:true}).sort({fiscalYear:-1,department:1,code:1}));}catch(e){n(e);}});
router.post("/budgets",allow("superadmin","accountant","bursar","head"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),fiscalYear:z.string().min(4),department:z.string().min(2),accountCode:z.string().min(2),approvedAmount:z.string()}).parse(q.body);
 const amount=money(d.approvedAmount);if(!await Account.exists({code:d.accountCode,type:"expense",active:true}))throw new Error("Select an active expense account.");
 const b=await Budget.create({...d,approvedAmount:dec(amount)});await audit(q.user,"budget.created","Budget",b._id,b.code);s.status(201).json(b);
 }catch(e){n(e);}});
router.get("/resource-allocations",async(_q,s,n)=>{try{s.json(await ResourceAllocation.find().populate("budgetId","code name fiscalYear department approvedAmount").sort({createdAt:-1}).limit(300));}catch(e){n(e);}});
router.post("/resource-allocations",allow("superadmin","accountant","bursar","finance_clerk","procurement","stores"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),budgetId:z.string(),reference:z.string().optional(),description:z.string().min(3),amount:z.string()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.budgetId)||!await Budget.exists({_id:d.budgetId,active:true}))throw new Error("Select an active budget.");
 const a=await ResourceAllocation.create({...d,amount:dec(money(d.amount)),requestedBy:q.user._id,status:"pending_approval"});await audit(q.user,"resource_allocation.submitted","ResourceAllocation",a._id,a.number);s.status(201).json(a);
 }catch(e){n(e);}});
router.patch("/resource-allocations/:id/approve",allow("superadmin","accountant","bursar","head"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
  const a=await ResourceAllocation.findById(q.params.id).session(session);if(!a||a.status!=="pending_approval")throw new Error("Allocation is not awaiting approval.");
  if(String(a.requestedBy)===String(q.user._id))throw new Error("Maker-checker rule: you cannot approve your own allocation.");
  const budget=await Budget.findById(a.budgetId).session(session);if(!budget||!budget.active)throw new Error("Budget is no longer active.");
  const used=await ResourceAllocation.aggregate([{$match:{budgetId:budget._id,status:{$in:["approved","committed"]}}},{$group:{_id:null,total:{$sum:{$toDouble:"$amount"}}}}]).session(session);
  const remaining=Number(budget.approvedAmount.toString())-Number(used[0]?.total||0);
  if(Number(a.amount.toString())>remaining+0.000001)throw new Error("Allocation exceeds the remaining budget of "+remaining.toFixed(2)+".");
  a.status="approved";a.approvedBy=q.user._id;a.approvedAt=new Date();budget.allocatedAmount=dec((Number((budget.allocatedAmount||dec("0.00")).toString())+Number(a.amount.toString())).toFixed(2));await budget.save({session});await a.save({session});await audit(q.user,"resource_allocation.approved","ResourceAllocation",a._id,a.number,session);result=a;
 });s.json(result);
 }catch(e){n(e);}finally{await session.endSession();}});

router.get("/dashboard",async(_q,s,n)=>{try{
 const [students,guardians,classes,customers,suppliers,invoices,receipts,bills,vouchers,accounts]=await Promise.all([Student.countDocuments(),Guardian.countDocuments({active:true}),AcademicClass.countDocuments({active:true}),Customer.countDocuments(),Supplier.countDocuments(),Invoice.countDocuments(),Receipt.countDocuments(),SupplierBill.countDocuments(),PaymentVoucher.countDocuments(),Account.countDocuments()]);
 s.json({students,guardians,classes,customers,suppliers,invoices,receipts,bills,vouchers,accounts});
 }catch(e){n(e);}});
router.get("/accounts",async(_q,s,n)=>{try{s.json(await Account.find({active:true}).sort({code:1}));}catch(e){n(e);}});
router.post("/accounts",allow("superadmin","accountant","bursar"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),type:z.enum(["asset","liability","equity","income","expense"]),parentCode:z.string().optional()}).parse(q.body);
 const a=await Account.create(d);await audit(q.user,"account.created","Account",a._id,a.code);s.status(201).json(a);
 }catch(e){n(e);}});
for(const [path,Model] of [["customers",Customer],["suppliers",Supplier]]){
 router.get("/"+path,async(q,s,n)=>{try{const term=String(q.query.q||"");const filter=term?{$or:[{name:{$regex:term,$options:"i"}},{code:{$regex:term,$options:"i"}},{email:{$regex:term,$options:"i"}}]}:{};s.json(await Model.find(filter).sort({name:1}).limit(250));}catch(e){n(e);}});
 router.post("/"+path,allow("superadmin","finance_clerk","accountant","bursar","procurement"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),email:z.string().email().optional().or(z.literal("")),phone:z.string().optional(),address:z.string().optional(),nationalId:z.string().optional()}).parse(q.body);
 const p=await Model.create(d);await audit(q.user,path.slice(0,-1)+".created",path,p._id,p.code);s.status(201).json(p);
 }catch(e){n(e);}});
}
router.get("/invoices",async(_q,s,n)=>{try{s.json(await Invoice.find().populate("customerId","code name").sort({createdAt:-1}).limit(250));}catch(e){n(e);}});
router.post("/invoices",allow("superadmin","finance_clerk","accountant","bursar"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),customerId:z.string(),studentName:z.string().optional(),studentNumber:z.string().optional(),issueDate:z.string(),dueDate:z.string().optional(),currency:z.string().length(3).default("USD"),lines:z.array(z.object({description:z.string().min(1),quantity:z.string(),unitPrice:z.string(),accountCode:z.string()})).min(1)}).parse(q.body);
 if(!mongoose.isValidObjectId(d.customerId)||!await Customer.exists({_id:d.customerId}))throw new Error("Select a valid customer.");
 const lines=d.lines.map(l=>{const qty=money(l.quantity),price=money(l.unitPrice);return {...l,quantity:dec(qty),unitPrice:dec(price),amount:dec((Number(qty)*Number(price)).toFixed(2))};});
 const total=lines.reduce((v,l)=>v+Number(l.amount.toString()),0).toFixed(2);
 const inv=await Invoice.create({...d,lines,total:dec(total),createdBy:q.user._id,status:"draft"});
 await audit(q.user,"invoice.created","Invoice",inv._id,inv.number);s.status(201).json(inv);
 }catch(e){n(e);}});
router.post("/invoices/:id/post",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
 const inv=await Invoice.findById(q.params.id).session(session);if(!inv||inv.status!=="draft")throw new Error("Only a draft invoice can be posted.");
 const ar=await Account.findOne({code:"1100",type:"asset",active:true}).session(session);if(!ar)throw new Error("Configure accounts receivable control account 1100.");
 for(const l of inv.lines){const a=await Account.findOne({code:l.accountCode,type:"income",active:true}).session(session);if(!a)throw new Error("Revenue account "+l.accountCode+" is missing or not an income account.");}
 const lines=[{accountCode:ar.code,debit:inv.total,credit:dec("0.00"),description:"Accounts receivable"} ,...inv.lines.map(l=>({accountCode:l.accountCode,debit:dec("0.00"),credit:l.amount,description:l.description}))];
 const journal=(await Journal.create([{number:"JRN-"+new mongoose.Types.ObjectId().toString(),date:inv.issueDate,currency:inv.currency,sourceType:"invoice",sourceId:inv._id,description:"Invoice "+inv.number,lines,createdBy:q.user._id}],{session}))[0];
 inv.status="posted";inv.paidAmount=dec("0.00");inv.postedAt=new Date();await inv.save({session});await audit(q.user,"invoice.posted","Invoice",inv._id,inv.number,session);result={invoice:inv,journal};
 });s.json(result);
 }catch(e){n(e);}finally{await session.endSession();}});
router.get("/receipts",async(_q,s,n)=>{try{s.json(await Receipt.find().populate("customerId","code name").sort({receivedAt:-1}).limit(250));}catch(e){n(e);}});
router.post("/receipts",allow("superadmin","finance_clerk","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
 const d=z.object({number:z.string().min(3),customerId:z.string(),invoiceId:z.string().optional(),amount:z.string(),currency:z.string().length(3).default("USD"),method:z.enum(["cash","bank_transfer","card","mobile_money","other"]),reference:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.customerId)||!await Customer.exists({_id:d.customerId}).session(session))throw new Error("Select a valid customer.");
 const amount=money(d.amount),cashCode=d.method==="cash"?"1000":"1010";
 const cash=await Account.findOne({code:cashCode,active:true}).session(session),ar=await Account.findOne({code:"1100",active:true}).session(session);
 if(!cash||!ar)throw new Error("Configure cash/bank and receivables control accounts first.");
 let allocatedInvoice=null;
 if(d.invoiceId){
  allocatedInvoice=await Invoice.findById(d.invoiceId).session(session);
  if(!allocatedInvoice||String(allocatedInvoice.customerId)!==d.customerId||!["posted","part_paid"].includes(allocatedInvoice.status))throw new Error("Receipt invoice must be an outstanding invoice for this customer.");
  if(allocatedInvoice.currency!==d.currency)throw new Error("Receipt and invoice currencies must match.");
  const outstanding=Number(allocatedInvoice.total.toString())-Number((allocatedInvoice.paidAmount||dec("0.00")).toString());
  if(Number(amount)>outstanding+0.000001)throw new Error("Receipt exceeds the invoice outstanding balance of "+outstanding.toFixed(2)+".");
  allocatedInvoice.paidAmount=dec((Number((allocatedInvoice.paidAmount||dec("0.00")).toString())+Number(amount)).toFixed(2));
  allocatedInvoice.status=Number(allocatedInvoice.paidAmount.toString())>=Number(allocatedInvoice.total.toString())?"paid":"part_paid";
  await allocatedInvoice.save({session});
 }
 const receipt=(await Receipt.create([{...d,amount:dec(amount),createdBy:q.user._id,postedAt:new Date()}],{session}))[0];
 const journal=(await Journal.create([{number:"JRN-"+new mongoose.Types.ObjectId().toString(),date:new Date(),currency:d.currency,sourceType:"receipt",sourceId:receipt._id,description:"Receipt "+d.number,lines:[{accountCode:cash.code,debit:dec(amount),credit:dec("0.00")},{accountCode:ar.code,debit:dec("0.00"),credit:dec(amount)}],createdBy:q.user._id}],{session}))[0];
 await audit(q.user,"receipt.posted","Receipt",receipt._id,receipt.number,session);result={receipt,journal};
 });s.status(201).json(result);
 }catch(e){n(e);}finally{await session.endSession();}});
router.get("/supplier-bills",async(_q,s,n)=>{try{s.json(await SupplierBill.find().populate("supplierId","code name").sort({createdAt:-1}).limit(250));}catch(e){n(e);}});
router.post("/supplier-bills",allow("superadmin","accountant","bursar","procurement"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),supplierId:z.string(),supplierInvoiceNumber:z.string().optional(),issueDate:z.string(),dueDate:z.string().optional(),currency:z.string().length(3).default("USD"),description:z.string().min(2),expenseAccountCode:z.string(),amount:z.string()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.supplierId)||!await Supplier.exists({_id:d.supplierId}))throw new Error("Select a valid supplier.");
 const bill=await SupplierBill.create({...d,amount:dec(money(d.amount)),issueDate:new Date(d.issueDate),dueDate:d.dueDate?new Date(d.dueDate):undefined,createdBy:q.user._id});
 await audit(q.user,"supplier_bill.created","SupplierBill",bill._id,bill.number);s.status(201).json(bill);
 }catch(e){n(e);}});

// Post a supplier bill to the expense and accounts-payable control accounts.
router.post("/supplier-bills/:id/post",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
  const bill=await SupplierBill.findById(q.params.id).session(session);if(!bill||bill.status!=="draft")throw new Error("Only a draft supplier bill can be posted.");
  const expense=await Account.findOne({code:bill.expenseAccountCode,type:"expense",active:true}).session(session);
  const ap=await Account.findOne({code:"2000",type:"liability",active:true}).session(session);
  if(!expense||!ap)throw new Error("Configure the expense account and accounts-payable control account 2000.");
  const journal=(await Journal.create([{number:"JRN-"+new mongoose.Types.ObjectId().toString(),date:bill.issueDate,currency:bill.currency,sourceType:"supplier_bill",sourceId:bill._id,description:"Supplier bill "+bill.number,lines:[{accountCode:expense.code,debit:bill.amount,credit:dec("0.00"),description:bill.description},{accountCode:ap.code,debit:dec("0.00"),credit:bill.amount,description:"Accounts payable"}],createdBy:q.user._id}],{session}))[0];
  bill.status="posted";bill.postedAt=new Date();await bill.save({session});await audit(q.user,"supplier_bill.posted","SupplierBill",bill._id,bill.number,session);result={bill,journal};
 });s.json(result);
 }catch(e){n(e);}finally{await session.endSession();}});

router.get("/payment-vouchers",async(_q,s,n)=>{try{s.json(await PaymentVoucher.find().populate("supplierId","code name").sort({createdAt:-1}).limit(250));}catch(e){n(e);}});
router.post("/payment-vouchers",allow("superadmin","accountant","bursar","procurement"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),supplierId:z.string(),billId:z.string().optional(),amount:z.string(),currency:z.string().length(3).default("USD"),paymentMethod:z.enum(["cash","bank_transfer","cheque","other"])}).parse(q.body);
 if(!mongoose.isValidObjectId(d.supplierId)||!await Supplier.exists({_id:d.supplierId}))throw new Error("Select a valid supplier.");
 const v=await PaymentVoucher.create({...d,amount:dec(money(d.amount)),requestedBy:q.user._id,status:"pending_approval"});
 await audit(q.user,"payment_voucher.submitted","PaymentVoucher",v._id,v.number);s.status(201).json(v);
 }catch(e){n(e);}});
router.patch("/payment-vouchers/:id/approve",allow("superadmin","bursar","head"),async(q,s,n)=>{try{
 const v=await PaymentVoucher.findById(q.params.id);if(!v||v.status!=="pending_approval")throw new Error("Voucher is not awaiting approval.");
 if(String(v.requestedBy)===String(q.user._id))return s.status(403).json({message:"Maker-checker rule: you cannot approve your own voucher."});
 v.status="approved";v.approvedBy=q.user._id;await v.save();await audit(q.user,"payment_voucher.approved","PaymentVoucher",v._id,v.number);s.json(v);
 }catch(e){n(e);}});

// Execute an approved voucher: create the cash/bank-to-AP journal and mark it paid.
router.post("/payment-vouchers/:id/pay",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
  const v=await PaymentVoucher.findById(q.params.id).session(session);if(!v||v.status!=="approved")throw new Error("Only an approved payment voucher can be paid.");
  const supplier=await Supplier.findById(v.supplierId).session(session);if(!supplier)throw new Error("Voucher supplier no longer exists.");if(!v.billId)throw new Error("A supplier bill must be linked before payment so the AP balance can be settled correctly.");
  const cashCode=v.paymentMethod==="cash"?"1000":"1010";
  const cash=await Account.findOne({code:cashCode,type:"asset",active:true}).session(session);
  const ap=await Account.findOne({code:"2000",type:"liability",active:true}).session(session);
  if(!cash||!ap)throw new Error("Configure cash/bank account and accounts-payable control account 2000.");
  if(v.billId){
   const bill=await SupplierBill.findById(v.billId).session(session);
   if(!bill||String(bill.supplierId)!==String(v.supplierId)||!["posted","part_paid"].includes(bill.status))throw new Error("Select an outstanding posted bill for this supplier.");
   if(bill.currency!==v.currency)throw new Error("Voucher and bill currencies must match.");
   const paid=Number((bill.paidAmount||dec("0.00")).toString()),due=Number(bill.amount.toString())-paid;
   if(Number(v.amount.toString())>due+0.000001)throw new Error("Payment exceeds the bill outstanding balance of "+due.toFixed(2)+".");
   bill.paidAmount=dec((paid+Number(v.amount.toString())).toFixed(2));bill.status=Number(bill.paidAmount.toString())>=Number(bill.amount.toString())?"paid":"part_paid";await bill.save({session});
  }
  const journal=(await Journal.create([{number:"JRN-"+new mongoose.Types.ObjectId().toString(),date:new Date(),currency:v.currency,sourceType:"payment_voucher",sourceId:v._id,description:"Payment voucher "+v.number,lines:[{accountCode:ap.code,debit:v.amount,credit:dec("0.00"),description:"Accounts payable settlement"},{accountCode:cash.code,debit:dec("0.00"),credit:v.amount,description:"Cash/bank payment"}],createdBy:q.user._id}],{session}))[0];
  v.status="paid";v.paidAt=new Date();v.paymentReference=String(q.body?.paymentReference||"");await v.save({session});await audit(q.user,"payment_voucher.paid","PaymentVoucher",v._id,v.number,session);result={voucher:v,journal};
 });s.json(result);
 }catch(e){n(e);}finally{await session.endSession();}});


router.get("/cashbook",allow("superadmin","accountant","bursar","auditor","head"),async(q,s,n)=>{try{
 const filter={};if(q.query.account)filter.bankAccountCode=String(q.query.account);
 s.json(await BankTransaction.find(filter).sort({date:-1,createdAt:-1}).limit(500));
 }catch(e){n(e);}});
router.post("/cashbook",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
 const d=z.object({number:z.string().min(3),bankAccountCode:z.string().min(2),date:z.string(),direction:z.enum(["receipt","payment"]),amount:z.string(),currency:z.string().length(3).default("USD"),reference:z.string().optional(),description:z.string().min(3),contraAccountCode:z.string().min(2)}).parse(q.body);
 const amount=dec(money(d.amount));
 const bank=await Account.findOne({code:d.bankAccountCode,type:"asset",active:true}).session(session);
 const contra=await Account.findOne({code:d.contraAccountCode,active:true}).session(session);
 if(!bank||!contra||bank.code===contra.code)throw new Error("Choose an active bank asset account and a different active contra account.");
 const lines=d.direction==="receipt"?[{accountCode:bank.code,debit:amount,credit:dec("0.00"),description:"Bank receipt"},{accountCode:contra.code,debit:dec("0.00"),credit:amount,description:d.description}]:[{accountCode:contra.code,debit:amount,credit:dec("0.00"),description:d.description},{accountCode:bank.code,debit:dec("0.00"),credit:amount,description:"Bank payment"}];
 const journal=(await Journal.create([{number:"JRN-"+new mongoose.Types.ObjectId().toString(),date:new Date(d.date),currency:d.currency,sourceType:"cashbook",description:d.description,lines,createdBy:q.user._id}],{session}))[0];
 const txn=(await BankTransaction.create([{...d,amount,journalId:journal._id,createdBy:q.user._id}],{session}))[0];
 await audit(q.user,"cashbook.transaction_posted","BankTransaction",txn._id,txn.number,session);result={transaction:txn,journal};
 });s.status(201).json(result);
 }catch(e){n(e);}finally{await session.endSession();}});
router.get("/bank-statements",allow("superadmin","accountant","bursar","auditor","head"),async(q,s,n)=>{try{
 const filter={};if(q.query.account)filter.bankAccountCode=String(q.query.account);
 s.json(await BankStatementLine.find(filter).sort({statementDate:-1,createdAt:-1}).limit(500));
 }catch(e){n(e);}});
router.post("/bank-statements",allow("superadmin","accountant","bursar"),async(q,s,n)=>{try{
 const d=z.object({bankAccountCode:z.string().min(2),statementDate:z.string(),direction:z.enum(["receipt","payment"]),amount:z.string(),reference:z.string().optional(),description:z.string().optional()}).parse(q.body);
 if(!await Account.exists({code:d.bankAccountCode,type:"asset",active:true}))throw new Error("Choose an active bank asset account.");
 const line=await BankStatementLine.create({...d,statementDate:new Date(d.statementDate),amount:dec(money(d.amount))});
 await audit(q.user,"bank_statement.line_imported","BankStatementLine",line._id,line.reference||"Statement line");s.status(201).json(line);
 }catch(e){n(e);}});
router.patch("/bank-statements/:id/match",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
 const line=await BankStatementLine.findById(q.params.id).session(session);if(!line||line.status!=="unmatched")throw new Error("Statement line is already matched or does not exist.");
 const txn=await BankTransaction.findById(q.body.transactionId).session(session);if(!txn||txn.status!=="unreconciled")throw new Error("Choose an unreconciled cashbook transaction.");
 if(txn.bankAccountCode!==line.bankAccountCode||txn.direction!==line.direction||txn.amount.toString()!==line.amount.toString())throw new Error("Bank account, direction and amount must match exactly.");
 line.status="matched";line.matchedTransactionId=txn._id;line.matchedAt=new Date();line.matchedBy=q.user._id;
 txn.status="reconciled";txn.reconciledAt=new Date();txn.reconciledBy=q.user._id;
 await line.save({session});await txn.save({session});await audit(q.user,"bank_statement.line_matched","BankStatementLine",line._id,txn.number,session);result={statementLine:line,transaction:txn};
 });s.json(result);
 }catch(e){n(e);}finally{await session.endSession();}});



router.get("/reports/financial-statements",allow("superadmin","accountant","bursar","auditor","head"),async(q,s,n)=>{try{
 const match={status:"posted"};if(q.query.from||q.query.to){match.date={};if(q.query.from){const d=new Date(String(q.query.from));if(Number.isNaN(d.getTime()))throw new Error("Invalid report start date.");match.date.$gte=d;}if(q.query.to){const d=new Date(String(q.query.to));if(Number.isNaN(d.getTime()))throw new Error("Invalid report end date.");d.setHours(23,59,59,999);match.date.$lte=d;}}
 const grouped=await Journal.aggregate([{$match:match},{$unwind:"$lines"},{$group:{_id:{accountCode:"$lines.accountCode",currency:"$currency"},debit:{$sum:{$toDouble:"$lines.debit"}},credit:{$sum:{$toDouble:"$lines.credit"}}}},{$sort:{"_id.accountCode":1}}]);
 const accounts=await Account.find().lean(),byCode=new Map(accounts.map(a=>[a.code,a]));
 const rows=[];const totals={};
 for(const x of grouped){const a=byCode.get(x._id.accountCode)||{},currency=x._id.currency,debit=Number(x.debit),credit=Number(x.credit),type=a.type||"unknown";
  const balance=type==="income"||type==="liability"||type==="equity"?credit-debit:debit-credit;
  const statement=type==="income"?"Income Statement":type==="expense"?"Income Statement":["asset","liability","equity"].includes(type)?"Balance Sheet":"Other";
  rows.push({statement,accountCode:x._id.accountCode,accountName:a.name||"Unknown account",accountType:type,currency,balance:Number(balance.toFixed(2))});
  const t=totals[currency]||(totals[currency]={income:0,expenses:0,assets:0,liabilities:0,equity:0});
  if(type==="income")t.income+=credit-debit;else if(type==="expense")t.expenses+=debit-credit;else if(type==="asset")t.assets+=debit-credit;else if(type==="liability")t.liabilities+=credit-debit;else if(type==="equity")t.equity+=credit-debit;
 }
 const summary=Object.fromEntries(Object.entries(totals).map(([currency,t])=>{const earnings=t.income-t.expenses;return [currency,{income:Number(t.income.toFixed(2)),expenses:Number(t.expenses.toFixed(2)),netIncome:Number(earnings.toFixed(2)),assets:Number(t.assets.toFixed(2)),liabilities:Number(t.liabilities.toFixed(2)),equity:Number(t.equity.toFixed(2)),equityIncludingCurrentEarnings:Number((t.equity+earnings).toFixed(2)),balanced:Math.abs(t.assets-t.liabilities-t.equity-earnings)<0.01};}));
 s.json({from:q.query.from||null,to:q.query.to||new Date().toISOString().slice(0,10),rows,summary});
 }catch(e){n(e);}});

router.get("/reports/trial-balance",allow("superadmin","accountant","bursar","auditor","head"),async(q,s,n)=>{try{
 const match={status:"posted"};if(q.query.from||q.query.to){match.date={};if(q.query.from){const d=new Date(String(q.query.from));if(Number.isNaN(d.getTime()))throw new Error("Invalid report start date.");match.date.$gte=d;}if(q.query.to){const d=new Date(String(q.query.to));if(Number.isNaN(d.getTime()))throw new Error("Invalid report end date.");d.setHours(23,59,59,999);match.date.$lte=d;}}
 const grouped=await Journal.aggregate([{$match:match},{$unwind:"$lines"},{$group:{_id:{accountCode:"$lines.accountCode",currency:"$currency"},debit:{$sum:{$toDouble:"$lines.debit"}},credit:{$sum:{$toDouble:"$lines.credit"}}}},{$sort:{"_id.accountCode":1,"_id.currency":1}}]);
 const accounts=await Account.find().lean();const byCode=new Map(accounts.map(a=>[a.code,a]));
 const rows=grouped.map(x=>{const a=byCode.get(x._id.accountCode)||{};return {accountCode:x._id.accountCode,accountName:a.name||"Unknown account",accountType:a.type||"unknown",currency:x._id.currency,debit:Number(x.debit.toFixed(2)),credit:Number(x.credit.toFixed(2)),net:Number((x.debit-x.credit).toFixed(2))};});
 const totals={};for(const row of rows){const t=totals[row.currency]||(totals[row.currency]={debit:0,credit:0});t.debit+=row.debit;t.credit+=row.credit;}
 s.json({asAt:q.query.to||new Date().toISOString().slice(0,10),from:q.query.from||null,rows,totals:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,{debit:Number(v.debit.toFixed(2)),credit:Number(v.credit.toFixed(2)),balanced:Math.abs(v.debit-v.credit)<0.01}]))});
 }catch(e){n(e);}});

router.get("/journals",allow("superadmin","accountant","bursar","auditor","head"),async(_q,s,n)=>{try{s.json(await Journal.find().sort({date:-1}).limit(300));}catch(e){n(e);}});
router.get("/audit",allow("superadmin","accountant","bursar","auditor","head"),async(_q,s,n)=>{try{s.json(await AuditEvent.find().populate("actorId","name email").sort({occurredAt:-1}).limit(300));}catch(e){n(e);}});

const schoolLevels={Infants:["ECD A","ECD B","Grade 1","Grade 2"],Junior:["Grade 3","Grade 4","Grade 5","Grade 6","Grade 7"],High:["Form 1","Form 2","Form 3","Form 4","Lower Six","Upper Six"]};
router.get("/classes",async(q,s,n)=>{try{const f={};if(q.query.academicYear)f.academicYear=String(q.query.academicYear);if(q.query.school)f.school=String(q.query.school);s.json(await AcademicClass.find(f).sort({school:1,level:1,stream:1}).limit(500));}catch(e){n(e);}});
router.post("/classes",allow("superadmin","head"),async(q,s,n)=>{try{
 const d=z.object({school:z.enum(["Infants","Junior","High"]),level:z.string().min(2),stream:z.string().min(1).default("A"),academicYear:z.string().min(4),classTeacher:z.string().optional()}).parse(q.body);
 if(!schoolLevels[d.school].includes(d.level))throw new Error("Select a valid level for the selected school.");
 const c=await AcademicClass.create(d);await audit(q.user,"class.created","AcademicClass",c._id,d.school+" "+d.level+" "+d.stream);s.status(201).json(c);
 }catch(e){n(e);}});
router.get("/guardians",async(q,s,n)=>{try{const term=String(q.query.q||"");const f=term?{$or:[{firstName:{$regex:term,$options:"i"}},{lastName:{$regex:term,$options:"i"}},{phone:{$regex:term,$options:"i"}},{email:{$regex:term,$options:"i"}}]}:{active:true};s.json(await Guardian.find(f).sort({lastName:1,firstName:1}).limit(300));}catch(e){n(e);}});
router.post("/guardians",allow("superadmin","head","finance_clerk","bursar"),async(q,s,n)=>{try{
 const d=z.object({firstName:z.string().min(1),lastName:z.string().min(1),relationship:z.string().min(2),phone:z.string().min(5),alternatePhone:z.string().optional(),email:z.string().email().optional().or(z.literal("")),address:z.string().optional(),occupation:z.string().optional()}).parse(q.body);
 const g=await Guardian.create(d);await audit(q.user,"guardian.created","Guardian",g._id,g.firstName+" "+g.lastName);s.status(201).json(g);
}catch(e){n(e);}});
router.get("/students",async(q,s,n)=>{try{
 const f={};if(q.query.school)f.school=String(q.query.school);if(q.query.academicYear)f.academicYear=String(q.query.academicYear);if(q.query.status)f.enrolmentStatus=String(q.query.status);
 const term=String(q.query.q||"");if(term)f.$or=[{admissionNumber:{$regex:term,$options:"i"}},{firstName:{$regex:term,$options:"i"}},{lastName:{$regex:term,$options:"i"}}];
 s.json(await Student.find(f).populate("classId","school level stream academicYear").populate("guardianIds","firstName lastName relationship phone").populate("customerId","code name phone").sort({lastName:1,firstName:1}).limit(500));
}catch(e){n(e);}});
router.post("/students",allow("superadmin","head","finance_clerk","bursar"),async(q,s,n)=>{try{
 const d=z.object({admissionNumber:z.string().min(2),firstName:z.string().min(1),middleName:z.string().optional(),lastName:z.string().min(1),dateOfBirth:z.string().optional(),sex:z.enum(["Female","Male","Not specified"]).default("Not specified"),school:z.enum(["Infants","Junior","High"]),level:z.string().min(2),stream:z.string().default("A"),classId:z.string().optional(),academicYear:z.string().min(4),enrolmentDate:z.string().optional(),enrolmentStatus:z.enum(["active","transferred","withdrawn","completed"]).default("active"),guardianIds:z.array(z.string()).default([]),previousSchool:z.string().optional(),customerId:z.preprocess(v=>{const value=String(v??"").trim();return value||undefined;},z.string().optional())}).parse(q.body);
 if(!schoolLevels[d.school].includes(d.level))throw new Error("Select a valid level for the selected school.");
 let classRecord=null;if(d.classId){if(!mongoose.isValidObjectId(d.classId))throw new Error("Invalid class selection.");classRecord=await AcademicClass.findOne({_id:d.classId,school:d.school,level:d.level,academicYear:d.academicYear,active:true});if(!classRecord)throw new Error("Selected class does not match the student's school, level and academic year.");}
 if(d.customerId){if(!mongoose.isValidObjectId(d.customerId))throw new Error("The selected parent/customer account ID is invalid. Refresh the Students page and choose an account from the list, or leave the field blank.");if(!await Customer.exists({_id:d.customerId}))throw new Error("The selected parent/customer account no longer exists. Refresh the Customers register and choose an existing account, or leave the field blank.");}
 if(d.guardianIds.length){const valid=await Guardian.countDocuments({_id:{$in:d.guardianIds},active:true});if(valid!==new Set(d.guardianIds).size)throw new Error("One or more selected guardians are invalid.");}
 const student=await Student.create({...d,admissionNumber:d.admissionNumber.toUpperCase(),createdBy:q.user._id});await audit(q.user,"student.enrolled","Student",student._id,student.admissionNumber);s.status(201).json(await Student.findById(student._id).populate("classId","school level stream academicYear").populate("guardianIds","firstName lastName relationship phone").populate("customerId","code name phone"));
}catch(e){n(e);}});


router.get("/attendance/class-roster",allow("superadmin","head","finance_clerk","bursar","auditor"),async(q,s,n)=>{try{
 const id=String(q.query.classId||"");if(!mongoose.isValidObjectId(id))throw new Error("Select a valid class.");
 const cls=await AcademicClass.findById(id);if(!cls)throw new Error("Class not found.");
 const date=String(q.query.date||"");const session=String(q.query.session||"full_day");if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Use a date in YYYY-MM-DD format.");if(!["morning","afternoon","full_day"].includes(session))throw new Error("Invalid attendance session.");
 const students=await Student.find({classId:cls._id,enrolmentStatus:"active"}).select("admissionNumber firstName middleName lastName school level stream academicYear classId").sort({lastName:1,firstName:1});
 const existing=date?await AttendanceRecord.find({classId:cls._id,attendanceDate:new Date(date+"T00:00:00.000Z"),session}).select("studentId status note"):[];const marked=new Map(existing.map(x=>[String(x.studentId),x]));
 s.json({class:cls,students:students.map(x=>{const a=marked.get(String(x._id));return {...x.toObject(),status:a?.status||"present",note:a?.note||""};})});
}catch(e){n(e);}});
router.post("/attendance/class-roll-call",allow("superadmin","head","finance_clerk","bursar"),async(q,s,n)=>{try{
 const d=z.object({classId:z.string(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),session:z.enum(["morning","afternoon","full_day"]).default("full_day"),records:z.array(z.object({studentId:z.string(),status:z.enum(["present","absent","late","excused"]),note:z.string().optional()})).min(1).max(250)}).parse(q.body);
 if(!mongoose.isValidObjectId(d.classId))throw new Error("Select a valid class.");
 const cls=await AcademicClass.findById(d.classId);if(!cls)throw new Error("Class not found.");
 const ids=d.records.map(x=>x.studentId);if(ids.some(x=>!mongoose.isValidObjectId(x))||new Set(ids).size!==ids.length)throw new Error("The roll call contains an invalid or duplicate student.");
 const students=await Student.find({_id:{$in:ids},classId:cls._id,enrolmentStatus:"active"}).select("_id admissionNumber");
 if(students.length!==ids.length)throw new Error("Every selected student must be an active member of this class.");
 const attendanceDate=new Date(d.date+"T00:00:00.000Z"),studentMap=new Map(students.map(x=>[String(x._id),x]));
 const operations=d.records.map(x=>({updateOne:{filter:{studentId:x.studentId,attendanceDate,session:d.session},update:{$set:{classId:cls._id,status:x.status,note:x.note||"",markedBy:q.user._id}},upsert:true}}));
 const result=await AttendanceRecord.bulkWrite(operations,{ordered:true});
 for(const x of d.records){const student=studentMap.get(x.studentId);await audit(q.user,"attendance.roll_call_marked","AttendanceRecord",student._id,student.admissionNumber+" / "+d.date+" / "+x.status);}
 s.status(200).json({classId:cls._id,date:d.date,session:d.session,submitted:d.records.length,created:result.upsertedCount||0,updated:result.modifiedCount||0,message:"Class roll call saved."});
}catch(e){n(e);}});
router.get("/attendance",allow("superadmin","head","finance_clerk","bursar","auditor"),async(q,s,n)=>{try{
 const f={};if(q.query.date){const date=String(q.query.date);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error("Use a date in YYYY-MM-DD format.");f.attendanceDate=new Date(date+"T00:00:00.000Z");}
 if(q.query.classId){if(!mongoose.isValidObjectId(String(q.query.classId)))throw new Error("Invalid class selection.");f.classId=q.query.classId;}
 if(q.query.status)f.status=String(q.query.status);
 s.json(await AttendanceRecord.find(f).populate("studentId","admissionNumber firstName lastName school level stream academicYear").populate("classId","school level stream academicYear").populate("markedBy","name").sort({attendanceDate:-1,createdAt:-1}).limit(1000));
}catch(e){n(e);}});
router.post("/attendance",allow("superadmin","head","finance_clerk","bursar"),async(q,s,n)=>{try{
 const d=z.object({studentId:z.string(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),session:z.enum(["morning","afternoon","full_day"]).default("full_day"),status:z.enum(["present","absent","late","excused"]),note:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.studentId))throw new Error("Select a valid student.");
 const student=await Student.findById(d.studentId).populate("classId");if(!student||student.enrolmentStatus!=="active")throw new Error("Attendance can only be recorded for an active student.");
 const attendanceDate=new Date(d.date+"T00:00:00.000Z");
 const record=await AttendanceRecord.create({studentId:student._id,classId:student.classId?._id,attendanceDate,session:d.session,status:d.status,note:d.note,markedBy:q.user._id});
 await audit(q.user,"attendance.recorded","AttendanceRecord",record._id,student.admissionNumber+" / "+d.status);
 s.status(201).json(await AttendanceRecord.findById(record._id).populate("studentId","admissionNumber firstName lastName school level stream").populate("classId","school level stream academicYear"));
}catch(e){n(e);}});

router.get("/attendance/summary",allow("superadmin","head","finance_clerk","bursar","auditor"),async(q,s,n)=>{try{
 const f={};const from=String(q.query.fromDate||""),to=String(q.query.toDate||"");
 if(from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))throw new Error("Use YYYY-MM-DD for the start date.");
 if(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))throw new Error("Use YYYY-MM-DD for the end date.");
 if(from&&to&&from>to)throw new Error("Start date cannot be after end date.");
 if(from||to)f.attendanceDate={...(from?{$gte:new Date(from+"T00:00:00.000Z")}:{}),...(to?{$lt:new Date(new Date(to+"T00:00:00.000Z").getTime()+86400000)}:{})};
 if(q.query.classId){if(!mongoose.isValidObjectId(String(q.query.classId)))throw new Error("Invalid class selection.");f.classId=q.query.classId;}
 if(q.query.studentId){if(!mongoose.isValidObjectId(String(q.query.studentId)))throw new Error("Invalid student selection.");f.studentId=q.query.studentId;}
 if(q.query.academicYear){const classes=await AcademicClass.find({academicYear:String(q.query.academicYear)}).select("_id");f.classId={$in:classes.map(x=>x._id)};}
 const records=await AttendanceRecord.find(f).populate("studentId","admissionNumber firstName middleName lastName school level stream academicYear").populate("classId","school level stream academicYear").sort({attendanceDate:1}).limit(25000).lean();
 const grouped=new Map();
 for(const r of records){if(!r.studentId)continue;const sid=String(r.studentId._id),key=sid+"|"+String(r.classId?._id||"");let x=grouped.get(key);
  if(!x){x={studentId:sid,admissionNumber:r.studentId.admissionNumber,studentName:[r.studentId.firstName,r.studentId.middleName,r.studentId.lastName].filter(Boolean).join(" "),school:r.studentId.school,level:r.studentId.level,stream:r.studentId.stream,academicYear:r.studentId.academicYear,className:r.classId?[r.classId.school,r.classId.level,r.classId.stream].filter(Boolean).join(" / "):"Unassigned",totalSessions:0,present:0,absent:0,late:0,excused:0};grouped.set(key,x);}
  x.totalSessions++;x[r.status]=(x[r.status]||0)+1;
 }
 const rows=[...grouped.values()].map(x=>({...x,eligibleSessions:x.totalSessions-x.excused,attendanceRate:x.totalSessions===x.excused?null:Number(((x.present+x.late)/(x.totalSessions-x.excused)*100).toFixed(1))})).sort((a,b)=>a.className.localeCompare(b.className)||a.studentName.localeCompare(b.studentName));
 const totals=rows.reduce((t,x)=>{for(const k of ["totalSessions","present","absent","late","excused","eligibleSessions"])t[k]+=x[k];return t;},{students:rows.length,totalSessions:0,present:0,absent:0,late:0,excused:0,eligibleSessions:0});
 totals.attendanceRate=totals.eligibleSessions?Number(((totals.present+totals.late)/totals.eligibleSessions*100).toFixed(1)):null;
 s.json({rows,totals,recordCount:records.length,truncated:records.length===25000,rateDefinition:"(present + late) / (present + absent + late); excused sessions excluded. Each record is one marked session, not one school day."});
}catch(e){n(e);}});

router.get("/fee-structures",async(q,s,n)=>{try{const f={active:true};if(q.query.school)f.school=String(q.query.school);if(q.query.level)f.level=String(q.query.level);if(q.query.academicYear)f.academicYear=String(q.query.academicYear);s.json(await FeeStructure.find(f).sort({academicYear:-1,school:1,level:1,name:1}));}catch(e){n(e);}});
router.post("/fee-structures",allow("superadmin","head","accountant","bursar"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),school:z.enum(["Infants","Junior","High"]),level:z.string().min(2),academicYear:z.string().min(4),currency:z.string().length(3).default("USD"),amount:z.string(),incomeAccountCode:z.string().min(2),dueDate:z.string().optional()}).parse(q.body);
 if(!schoolLevels[d.school].includes(d.level))throw new Error("Select a valid level for the selected school.");
 if(!await Account.exists({code:d.incomeAccountCode,type:"income",active:true}))throw new Error("Select an active income account for fee revenue.");
 const f=await FeeStructure.create({...d,amount:dec(money(d.amount)),dueDate:d.dueDate||undefined,createdBy:q.user._id});await audit(q.user,"fee_structure.created","FeeStructure",f._id,f.code);s.status(201).json(f);
}catch(e){n(e);}});
async function feeBillingCandidates(fee,session){
 const students=await Student.find({school:fee.school,level:fee.level,academicYear:fee.academicYear,enrolmentStatus:"active"}).sort({admissionNumber:1}).session(session||null);
 const existing=await Invoice.find({feeStructureId:fee._id}).select("studentNumber").session(session||null);
 const billed=new Set(existing.map(x=>x.studentNumber));
 const eligible=[],excluded=[];
 for(const student of students){
  if(!student.customerId){excluded.push({studentNumber:student.admissionNumber,studentName:student.firstName+" "+student.lastName,reason:"No parent/customer account linked"});continue;}
  if(billed.has(student.admissionNumber)){excluded.push({studentNumber:student.admissionNumber,studentName:student.firstName+" "+student.lastName,reason:"Already billed for this fee structure"});continue;}
  eligible.push(student);
 }
 return {eligible,excluded};
}
router.get("/student-fees",async(q,s,n)=>{try{
 const f={studentNumber:{$exists:true,$ne:""}};if(q.query.studentNumber)f.studentNumber=String(q.query.studentNumber);if(q.query.status)f.status=String(q.query.status);
 s.json(await Invoice.find(f).populate("customerId","code name").sort({createdAt:-1}).limit(500));
}catch(e){n(e);}});
router.get("/student-fees/statements",allow("superadmin","head","finance_clerk","accountant","bursar","auditor"),async(q,s,n)=>{try{
 const sf={};if(q.query.school)sf.school=String(q.query.school);if(q.query.academicYear)sf.academicYear=String(q.query.academicYear);
 if(q.query.studentNumber)sf.admissionNumber=String(q.query.studentNumber);
 const students=await Student.find(sf).select("admissionNumber firstName lastName school level academicYear customerId").populate("customerId","code name").lean();
 const byNumber=new Map(students.map(x=>[x.admissionNumber,x]));
 const f={studentNumber:{$in:students.map(x=>x.admissionNumber)}};
 if(q.query.status)f.status=String(q.query.status);
 const invoices=await Invoice.find(f).populate("customerId","code name").sort({studentNumber:1,issueDate:1,createdAt:1}).lean();
 const totals={};
 const rows=invoices.map(inv=>{
  const student=byNumber.get(inv.studentNumber)||{};
  const billed=Number(inv.total?.toString?.()??inv.total??0),paid=Number(inv.paidAmount?.toString?.()??inv.paidAmount??0),outstanding=Math.max(0,billed-paid);
  const currency=inv.currency||"USD",t=totals[currency]||(totals[currency]={billed:0,paid:0,outstanding:0});
  t.billed+=billed;t.paid+=paid;t.outstanding+=outstanding;
  return {invoiceId:inv._id,invoiceNumber:inv.number,studentNumber:inv.studentNumber,studentName:inv.studentName,school:student.school||"",level:student.level||"",academicYear:student.academicYear||"",customer:inv.customerId?.name||"",customerCode:inv.customerId?.code||"",issueDate:inv.issueDate,dueDate:inv.dueDate,billed:Number(billed.toFixed(2)),paid:Number(paid.toFixed(2)),outstanding:Number(outstanding.toFixed(2)),currency,status:inv.status,overdue:!!(inv.dueDate&&new Date(inv.dueDate)<new Date()&&outstanding>0&&inv.status!=="draft"&&inv.status!=="void")};
 });
 const summary=Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([key,value])=>[key,Number(value.toFixed(2))]))]));
 s.json({count:rows.length,rows,totals:summary});
}catch(e){n(e);}});
router.get("/student-fees/bulk-preview",allow("superadmin","head","finance_clerk","accountant","bursar"),async(q,s,n)=>{try{
 const id=String(q.query.feeStructureId||"");if(!mongoose.isValidObjectId(id))throw new Error("Select a valid fee structure.");
 const fee=await FeeStructure.findOne({_id:id,active:true});if(!fee)throw new Error("Fee structure is not active.");
 const {eligible,excluded}=await feeBillingCandidates(fee);
 s.json({feeStructure:{id:fee._id,code:fee.code,name:fee.name,school:fee.school,level:fee.level,academicYear:fee.academicYear,amount:fee.amount.toString(),currency:fee.currency},eligibleCount:eligible.length,excludedCount:excluded.length,eligible:eligible.map(x=>({studentNumber:x.admissionNumber,studentName:x.firstName+" "+x.lastName})),excluded});
}catch(e){n(e);}});
router.post("/student-fees/bulk",allow("superadmin","head","finance_clerk","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 const d=z.object({feeStructureId:z.string(),invoicePrefix:z.string().min(2).max(16).regex(/^[A-Za-z0-9-]+$/),issueDate:z.string(),dueDate:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.feeStructureId))throw new Error("Select a valid fee structure.");
 let result;await session.withTransaction(async()=>{
  const fee=await FeeStructure.findOne({_id:d.feeStructureId,active:true}).session(session);if(!fee)throw new Error("Fee structure is not active.");
  const {eligible,excluded}=await feeBillingCandidates(fee,session);
  const docs=eligible.map(student=>({number:d.invoicePrefix.toUpperCase()+"-"+student.admissionNumber,customerId:student.customerId,studentName:student.firstName+" "+student.lastName,studentNumber:student.admissionNumber,feeStructureId:fee._id,issueDate:new Date(d.issueDate),dueDate:d.dueDate?new Date(d.dueDate):fee.dueDate,currency:fee.currency,lines:[{description:fee.name,quantity:dec("1.00"),unitPrice:fee.amount,amount:fee.amount,accountCode:fee.incomeAccountCode}],total:fee.amount,createdBy:q.user._id,status:"draft"}));
  if(docs.length){
   const created=await Invoice.create(docs,{session});
   for(const inv of created)await audit(q.user,"student_fee.bulk_billed","Invoice",inv._id,inv.studentNumber+" / "+fee.code,session);
  }
  result={created:docs.length,excluded,invoiceNumbers:docs.map(x=>x.number),status:"draft"};
 });
 s.status(201).json(result);
}catch(e){n(e);}finally{await session.endSession();}});
router.post("/student-fees",allow("superadmin","head","finance_clerk","accountant","bursar"),async(q,s,n)=>{try{
 const d=z.object({studentId:z.string(),feeStructureId:z.string(),invoiceNumber:z.string().min(3),issueDate:z.string(),dueDate:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.studentId)||!mongoose.isValidObjectId(d.feeStructureId))throw new Error("Select a valid student and fee structure.");
 const student=await Student.findById(d.studentId);if(!student||student.enrolmentStatus!=="active")throw new Error("Student is not active or could not be found.");
 if(!student.customerId)throw new Error("Link this student to a parent/customer account before billing.");
 const fee=await FeeStructure.findOne({_id:d.feeStructureId,active:true});if(!fee)throw new Error("Fee structure is not active.");
 if(student.school!==fee.school||student.level!==fee.level||student.academicYear!==fee.academicYear)throw new Error("Fee structure does not match the student's school, level and academic year.");
 if(await Invoice.exists({feeStructureId:fee._id,studentNumber:student.admissionNumber}))throw new Error("This student has already been billed for this fee structure.");
 const invoice=await Invoice.create({number:d.invoiceNumber,customerId:student.customerId,studentName:[student.firstName,student.lastName].join(" "),studentNumber:student.admissionNumber,feeStructureId:fee._id,issueDate:d.issueDate,dueDate:d.dueDate||fee.dueDate,currency:fee.currency,lines:[{description:fee.name,quantity:dec("1.00"),unitPrice:fee.amount,amount:fee.amount,accountCode:fee.incomeAccountCode}],total:fee.amount,createdBy:q.user._id,status:"draft"});
 await audit(q.user,"student_fee.billed","Invoice",invoice._id,student.admissionNumber+" / "+fee.name);s.status(201).json(invoice);
}catch(e){n(e);}});



// Human Resources: employee and organisational registers
router.get("/departments",async(_q,s,n)=>{try{s.json(await Department.find().sort({name:1}));}catch(e){n(e);}});
router.post("/departments",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),description:z.string().optional()}).parse(q.body);
 const x=await Department.create(d);await audit(q.user,"department.created","Department",x._id,x.code);s.status(201).json(x);
}catch(e){n(e);}});
router.get("/job-positions",async(_q,s,n)=>{try{s.json(await JobPosition.find().populate("departmentId","code name").sort({title:1}));}catch(e){n(e);}});
router.post("/job-positions",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),title:z.string().min(2),departmentId:z.string(),description:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.departmentId)||!await Department.exists({_id:d.departmentId,active:true}))throw new Error("Select an active department.");
 const x=await JobPosition.create(d);await audit(q.user,"job_position.created","JobPosition",x._id,x.code);s.status(201).json(x);
}catch(e){n(e);}});
router.get("/salary-components",async(_q,s,n)=>{try{s.json(await SalaryComponent.find().sort({type:1,name:1}));}catch(e){n(e);}});
router.post("/salary-components",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({code:z.string().min(2),name:z.string().min(2),type:z.enum(["earning","deduction"]),accountCode:z.string().min(2),description:z.string().optional()}).parse(q.body);
 const expected=d.type==="earning"?"expense":"liability";
 if(!await Account.exists({code:d.accountCode,type:expected,active:true}))throw new Error("The selected account must be an active "+expected+" account.");
 const x=await SalaryComponent.create(d);await audit(q.user,"salary_component.created","SalaryComponent",x._id,x.code);s.status(201).json(x);
}catch(e){n(e);}});
router.get("/employees",allow("superadmin","head","accountant","bursar","auditor","hr_manager","payroll_clerk"),async(q,s,n)=>{try{
 const f={};if(q.query.status)f.status=String(q.query.status);if(q.query.departmentId&&mongoose.isValidObjectId(q.query.departmentId))f.departmentId=q.query.departmentId;
 s.json(await Employee.find(f).select(q.user.role==="payroll_clerk"?"-nationalId -address -dateOfBirth":"").populate("departmentId","code name").populate("positionId","code title").sort({employeeNumber:1}).limit(1000));
}catch(e){n(e);}});
router.post("/employees",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({employeeNumber:z.string().min(2),firstName:z.string().min(1),middleName:z.string().optional(),lastName:z.string().min(1),email:z.string().email().optional().or(z.literal("")),phone:z.string().optional(),address:z.string().optional(),nationalId:z.string().optional(),hireDate:z.string(),employmentType:z.enum(["permanent","contract","part_time","temporary"]),departmentId:z.string(),positionId:z.string().optional(),basicSalary:z.string(),currency:z.string().length(3),salaryExpenseAccountCode:z.string().min(2),payItems:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.departmentId)||!await Department.exists({_id:d.departmentId,active:true}))throw new Error("Select an active department.");
 if(d.positionId&&(!mongoose.isValidObjectId(d.positionId)||!await JobPosition.exists({_id:d.positionId,departmentId:d.departmentId,active:true})))throw new Error("Position must belong to the selected department.");
 if(!await Account.exists({code:d.salaryExpenseAccountCode,type:"expense",active:true}))throw new Error("Select an active salary expense account.");
 const payItems=[];for(const entry of (d.payItems||"").split(";").map(x=>x.trim()).filter(Boolean)){const [componentId,amountText]=entry.split(":");if(!mongoose.isValidObjectId(componentId)||!amountText)throw new Error("Pay items must use componentMongoId:amount; separate multiple items with semicolons.");const component=await SalaryComponent.findOne({_id:componentId,active:true});if(!component)throw new Error("Select valid active salary components.");payItems.push({componentId,amount:dec(money(amountText))});} const x=await Employee.create({...d,payItems,basicSalary:dec(money(d.basicSalary)),createdBy:q.user._id});await audit(q.user,"employee.created","Employee",x._id,x.employeeNumber);s.status(201).json(x);
}catch(e){n(e);}});
router.patch("/employees/:id/status",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({status:z.enum(["active","on_leave","suspended","terminated"])}).parse(q.body);
 const x=await Employee.findByIdAndUpdate(q.params.id,{status:d.status},{new:true});if(!x)throw new Error("Employee not found.");
 await audit(q.user,"employee.status_changed","Employee",x._id,x.employeeNumber+" → "+d.status);s.json(x);
}catch(e){n(e);}});

// Payroll is calculated from the employee's approved monthly pay and assigned pay items.
// Statutory rates are intentionally not hard-coded: configured deductions must be reviewed by Finance.
router.get("/payroll-runs",allow("superadmin","head","accountant","bursar","auditor","payroll_clerk"),async(_q,s,n)=>{try{s.json(await PayrollRun.find().sort({period:-1,createdAt:-1}).limit(300));}catch(e){n(e);}});
router.post("/payroll-runs",allow("superadmin","accountant","bursar","payroll_clerk"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),period:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),currency:z.string().length(3),payrollPayableAccountCode:z.string().min(2)}).parse(q.body);
 if(!await Account.exists({code:d.payrollPayableAccountCode,type:"liability",active:true}))throw new Error("Select an active payroll payable liability account.");
 const employees=await Employee.find({status:"active",currency:d.currency}).populate("payItems.componentId");
 if(!employees.length)throw new Error("No active employees found for this currency.");
 const lines=employees.map(emp=>{
  const earnings=[],deductions=[];let gross=Number(emp.basicSalary.toString()),deduct=0;
  for(const item of emp.payItems||[]){const comp=item.componentId;if(!comp||!comp.active)throw new Error("An employee has an inactive or missing salary component.");
   const amount=Number(item.amount.toString());if(!(amount>0))throw new Error("Invalid pay item amount.");
   const row={componentCode:comp.code,name:comp.name,amount:dec(amount.toFixed(2))};
   if(comp.type==="earning"){earnings.push(row);gross+=amount;}else{deductions.push(row);deduct+=amount;}
  }
  if(deduct>=gross)throw new Error("Deductions must be less than gross pay for "+emp.employeeNumber+".");
  return {employeeId:emp._id,employeeNumber:emp.employeeNumber,employeeName:emp.firstName+" "+emp.lastName,basicSalary:emp.basicSalary,earnings,deductions,grossPay:dec(gross.toFixed(2)),totalDeductions:dec(deduct.toFixed(2)),netPay:dec((gross-deduct).toFixed(2))};
 });
 const sum=k=>lines.reduce((v,x)=>v+Number(x[k].toString()),0).toFixed(2);
 const run=await PayrollRun.create({...d,lines,grossTotal:dec(sum("grossPay")),deductionTotal:dec(sum("totalDeductions")),netTotal:dec(sum("netPay")),createdBy:q.user._id,status:"pending_approval"});
 await audit(q.user,"payroll_run.created","PayrollRun",run._id,run.number+" / "+run.period);s.status(201).json(run);
}catch(e){n(e);}});
router.patch("/payroll-runs/:id/approve",allow("superadmin","head","accountant"),async(q,s,n)=>{try{
 const run=await PayrollRun.findById(q.params.id);if(!run||run.status!=="pending_approval")throw new Error("Payroll run is not awaiting approval.");
 if(String(run.createdBy)===String(q.user._id))throw new Error("Maker-checker rule: you cannot approve a payroll run you created.");
 run.status="approved";run.approvedBy=q.user._id;run.approvedAt=new Date();await run.save();
 await audit(q.user,"payroll_run.approved","PayrollRun",run._id,run.number);s.json(run);
}catch(e){n(e);}});
router.post("/payroll-runs/:id/post",allow("superadmin","accountant"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
  const run=await PayrollRun.findById(q.params.id).session(session);if(!run||run.status!=="approved")throw new Error("Only an approved payroll run can be posted.");
  const debitMap=new Map(),creditMap=new Map();
  for(const line of run.lines){
   const emp=await Employee.findById(line.employeeId).session(session);if(!emp)throw new Error("An employee in this payroll no longer exists.");
   const add=(map,code,value)=>map.set(code,(map.has(code)?map.get(code):0)+Number(value.toString()));
   add(debitMap,emp.salaryExpenseAccountCode,line.basicSalary);
   for(const item of line.earnings){const comp=await SalaryComponent.findOne({code:item.componentCode,type:"earning",active:true}).session(session);if(!comp)throw new Error("Earning component "+item.componentCode+" is inactive or missing.");add(debitMap,comp.accountCode,item.amount);}
   for(const item of line.deductions){const comp=await SalaryComponent.findOne({code:item.componentCode,type:"deduction",active:true}).session(session);if(!comp)throw new Error("Deduction component "+item.componentCode+" is inactive or missing.");add(creditMap,comp.accountCode,item.amount);}
   add(creditMap,run.payrollPayableAccountCode,line.netPay);
  }
  const codes=[...new Set([...debitMap.keys(),...creditMap.keys()])];
  for(const code of codes)if(!await Account.exists({code,active:true}).session(session))throw new Error("Payroll account "+code+" is inactive or missing.");
  const lines=[...debitMap].map(([accountCode,v])=>({accountCode,debit:dec(v.toFixed(2)),credit:dec("0.00"),description:"Payroll expense "+run.period})).concat([...creditMap].map(([accountCode,v])=>({accountCode,debit:dec("0.00"),credit:dec(v.toFixed(2)),description:"Payroll liabilities "+run.period})));
  const debit=[...debitMap.values()].reduce((a,b)=>a+b,0),credit=[...creditMap.values()].reduce((a,b)=>a+b,0);
  if(Math.abs(debit-credit)>0.005)throw new Error("Payroll journal is not balanced.");
  const [journal]=await Journal.create([{number:"PAY-"+run.number,date:new Date(run.period+"-01T00:00:00.000Z"),currency:run.currency,sourceType:"payroll",sourceId:run._id,description:"Payroll "+run.period,lines,status:"posted",createdBy:q.user._id}],{session});
  run.status="posted";run.journalId=journal._id;run.postedAt=new Date();await run.save({session});
  await audit(q.user,"payroll_run.posted","PayrollRun",run._id,run.number,session);result=run;
 });
 s.json(result);
}catch(e){n(e);}finally{await session.endSession();}});



// Employee file history: append-only event records for traceability.
router.get("/employees/:id/history",allow("superadmin","head","accountant","auditor","hr_manager"),async(q,s,n)=>{try{
 if(!mongoose.isValidObjectId(q.params.id))throw new Error("Invalid employee record.");
 s.json(await EmployeeHistory.find({employeeId:q.params.id}).populate("createdBy","name email").sort({effectiveDate:-1,createdAt:-1}).limit(500));
}catch(e){n(e);}});
router.post("/employees/:id/history",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({eventType:z.enum(["salary_change","promotion","department_transfer","position_change","contract_change","status_change","disciplinary","training","note"]),effectiveDate:z.string(),previousValue:z.string().optional(),newValue:z.string().optional(),notes:z.string().min(3)}).parse(q.body);
 if(!mongoose.isValidObjectId(q.params.id)||!await Employee.exists({_id:q.params.id}))throw new Error("Employee not found.");
 const x=await EmployeeHistory.create({...d,employeeId:q.params.id,effectiveDate:new Date(d.effectiveDate),createdBy:q.user._id});
 await audit(q.user,"employee.history_recorded","EmployeeHistory",x._id,d.eventType);s.status(201).json(x);
}catch(e){n(e);}});

// Leave requests have explicit approval; leave does not silently alter salary or attendance.
router.get("/leave-requests",allow("superadmin","head","accountant","bursar","auditor","hr_manager","payroll_clerk"),async(q,s,n)=>{try{
 const filter={};if(q.query.employeeId&&mongoose.isValidObjectId(q.query.employeeId))filter.employeeId=q.query.employeeId;if(q.query.status)filter.status=String(q.query.status);
 s.json(await LeaveRequest.find(filter).populate("employeeId","employeeNumber firstName lastName departmentId").populate("requestedBy","name").populate("approvedBy","name").sort({startDate:-1}).limit(500));
}catch(e){n(e);}});
router.post("/leave-requests",allow("superadmin","head","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({employeeId:z.string(),leaveType:z.enum(["annual","sick","maternity","paternity","compassionate","unpaid","other"]),startDate:z.string(),endDate:z.string(),workingDays:z.coerce.number().int().positive().optional(),reason:z.string().optional(),contactDuringLeave:z.string().optional()}).parse(q.body);
 if(!mongoose.isValidObjectId(d.employeeId)||!await Employee.exists({_id:d.employeeId,status:{$in:["active","on_leave"]}}))throw new Error("Select an active employee.");
 const start=new Date(d.startDate),end=new Date(d.endDate);if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||end<start)throw new Error("Leave end date must be on or after the start date.");
 const overlap=await LeaveRequest.exists({employeeId:d.employeeId,status:{$in:["pending_approval","approved"]},startDate:{$lte:end},endDate:{$gte:start}});
 if(overlap)throw new Error("This employee already has a pending or approved leave request overlapping those dates.");
 const x=await LeaveRequest.create({...d,startDate:start,endDate:end,requestedBy:q.user._id,status:"pending_approval"});
 await audit(q.user,"leave.requested","LeaveRequest",x._id,d.leaveType);s.status(201).json(x);
}catch(e){n(e);}});
router.patch("/leave-requests/:id/decision",allow("superadmin","head","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({decision:z.enum(["approved","rejected"]),decisionNote:z.string().optional()}).parse(q.body);
 const x=await LeaveRequest.findById(q.params.id);if(!x||x.status!=="pending_approval")throw new Error("Leave request is not awaiting a decision.");
 if(String(x.requestedBy)===String(q.user._id))throw new Error("Maker-checker rule: the requester cannot approve their own leave.");
 x.status=d.decision;x.approvedBy=q.user._id;x.approvedAt=new Date();x.decisionNote=d.decisionNote||"";await x.save();
 await audit(q.user,"leave."+d.decision,"LeaveRequest",x._id,x.leaveType);s.json(x);
}catch(e){n(e);}});

// Printable payslip data is available only after the payroll journal has been posted.
router.get("/payroll-runs/:id/payslips",allow("superadmin","head","accountant","bursar","auditor","payroll_clerk"),async(q,s,n)=>{try{
 const run=await PayrollRun.findById(q.params.id);if(!run||!["posted","paid"].includes(run.status))throw new Error("Payslips are available only for posted payroll runs.");
 s.json({school:"Martin Luther King Jnr. Family of Schools",run:{number:run.number,period:run.period,currency:run.currency,status:run.status,postedAt:run.postedAt},payslips:run.lines.map(x=>({employeeId:x.employeeId,employeeNumber:x.employeeNumber,employeeName:x.employeeName,basicSalary:x.basicSalary,earnings:x.earnings,deductions:x.deductions,grossPay:x.grossPay,totalDeductions:x.totalDeductions,netPay:x.netPay}))});
}catch(e){n(e);}});

// Payroll payment batch settles the payroll payable liability against one selected bank account.
router.get("/payroll-payment-batches",allow("superadmin","head","accountant","bursar","auditor","payroll_clerk"),async(_q,s,n)=>{try{s.json(await PayrollPaymentBatch.find().populate("payrollRunId","number period status").sort({createdAt:-1}).limit(300));}catch(e){n(e);}});
router.post("/payroll-payment-batches",allow("superadmin","accountant","bursar","payroll_clerk"),async(q,s,n)=>{try{
 const d=z.object({number:z.string().min(3),payrollRunId:z.string(),bankAccountCode:z.string().min(2)}).parse(q.body);
 const run=await PayrollRun.findById(d.payrollRunId);if(!run||run.status!=="posted")throw new Error("Select a posted, unpaid payroll run.");
 if(!await Account.exists({code:d.bankAccountCode,type:"asset",active:true}))throw new Error("Select an active bank asset account.");
 const lines=run.lines.map(x=>({employeeId:x.employeeId,employeeNumber:x.employeeNumber,employeeName:x.employeeName,amount:x.netPay,paymentMethod:"bank_transfer"}));
 const batch=await PayrollPaymentBatch.create({...d,period:run.period,currency:run.currency,payrollPayableAccountCode:run.payrollPayableAccountCode,lines,totalAmount:run.netTotal,createdBy:q.user._id,status:"pending_approval"});
 await audit(q.user,"payroll_payment_batch.created","PayrollPaymentBatch",batch._id,batch.number);s.status(201).json(batch);
}catch(e){n(e);}});
router.patch("/payroll-payment-batches/:id/approve",allow("superadmin","head","accountant","bursar"),async(q,s,n)=>{try{
 const batch=await PayrollPaymentBatch.findById(q.params.id);if(!batch||batch.status!=="pending_approval")throw new Error("Payment batch is not awaiting approval.");
 if(String(batch.createdBy)===String(q.user._id))throw new Error("Maker-checker rule: you cannot approve a batch you created.");
 batch.status="approved";batch.approvedBy=q.user._id;batch.approvedAt=new Date();await batch.save();
 await audit(q.user,"payroll_payment_batch.approved","PayrollPaymentBatch",batch._id,batch.number);s.json(batch);
}catch(e){n(e);}});
router.post("/payroll-payment-batches/:id/pay",allow("superadmin","accountant","bursar"),async(q,s,n)=>{const session=await mongoose.startSession();try{
 let result;await session.withTransaction(async()=>{
  const batch=await PayrollPaymentBatch.findById(q.params.id).session(session);if(!batch||batch.status!=="approved")throw new Error("Only an approved payroll payment batch can be executed.");
  const run=await PayrollRun.findById(batch.payrollRunId).session(session);if(!run||run.status!=="posted")throw new Error("The linked payroll run is no longer available for settlement.");
  const bank=await Account.findOne({code:batch.bankAccountCode,type:"asset",active:true}).session(session);
  const payable=await Account.findOne({code:batch.payrollPayableAccountCode,type:"liability",active:true}).session(session);
  if(!bank||!payable)throw new Error("The selected bank or payroll payable account is inactive or missing.");
  const total=Number(batch.totalAmount.toString()),lineTotal=batch.lines.reduce((v,x)=>v+Number(x.amount.toString()),0);
  if(Math.abs(total-lineTotal)>0.005||Math.abs(total-Number(run.netTotal.toString()))>0.005)throw new Error("Payment batch total does not reconcile to the payroll run.");
  const [journal]=await Journal.create([{number:"PAYSET-"+batch.number,date:new Date(),currency:batch.currency,sourceType:"payroll_payment_batch",sourceId:batch._id,description:"Payroll payment "+batch.period,lines:[{accountCode:payable.code,debit:dec(total.toFixed(2)),credit:dec("0.00"),description:"Settle net payroll payable"},{accountCode:bank.code,debit:dec("0.00"),credit:dec(total.toFixed(2)),description:"Payroll bank payment"}],createdBy:q.user._id}],{session});
  const [txn]=await BankTransaction.create([{number:"PAYB-"+batch.number,bankAccountCode:bank.code,date:new Date(),direction:"payment",amount:dec(total.toFixed(2)),currency:batch.currency,reference:batch.number,description:"Payroll payment batch "+batch.number,contraAccountCode:payable.code,journalId:journal._id,createdBy:q.user._id}],{session});
  batch.status="paid";batch.journalId=journal._id;batch.bankTransactionId=txn._id;batch.paidAt=new Date();batch.lines=batch.lines.map(x=>({...x.toObject(),paidAt:new Date(),paymentReference:x.paymentReference||batch.number}));await batch.save({session});
  run.status="paid";await run.save({session});await audit(q.user,"payroll_payment_batch.paid","PayrollPaymentBatch",batch._id,batch.number,session);result={batch,journal,bankTransaction:txn};
 });
 s.json(result);
}catch(e){n(e);}finally{await session.endSession();}});


router.get("/employee-history",allow("superadmin","head","accountant","auditor","hr_manager"),async(q,s,n)=>{try{
 const filter={};if(q.query.employeeId&&mongoose.isValidObjectId(q.query.employeeId))filter.employeeId=q.query.employeeId;
 s.json(await EmployeeHistory.find(filter).populate("employeeId","employeeNumber firstName lastName").populate("createdBy","name").sort({effectiveDate:-1,createdAt:-1}).limit(1000));
}catch(e){n(e);}});
router.post("/employee-history",allow("superadmin","head","accountant","hr_manager"),async(q,s,n)=>{try{
 const d=z.object({employeeId:z.string(),eventType:z.enum(["salary_change","promotion","department_transfer","position_change","contract_change","status_change","disciplinary","training","note"]),effectiveDate:z.string(),previousValue:z.string().optional(),newValue:z.string().optional(),notes:z.string().min(3)}).parse(q.body);
 if(!mongoose.isValidObjectId(d.employeeId)||!await Employee.exists({_id:d.employeeId}))throw new Error("Employee not found.");
 const x=await EmployeeHistory.create({...d,effectiveDate:new Date(d.effectiveDate),createdBy:q.user._id});
 await audit(q.user,"employee.history_recorded","EmployeeHistory",x._id,d.eventType);s.status(201).json(x);
}catch(e){n(e);}});

export default router;