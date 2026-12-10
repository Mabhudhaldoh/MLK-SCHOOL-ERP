import {Router} from "express";
import mongoose from "mongoose";
import {z} from "zod";
import {connectDB} from "../lib/db.js";
import {requireAuth,allow} from "../middleware/auth.js";
import {Account,Customer,Supplier,Invoice,Receipt,SupplierBill,PaymentVoucher,Journal,AuditEvent} from "../models/index.js";
const router=Router();
router.use(async(_q,_s,next)=>{try{await connectDB();next();}catch(e){next(e);}});
router.use(requireAuth);
const money=x=>{const s=String(x);if(!/^\\d+(\\.\\d{1,2})?$/.test(s)||Number(s)<=0)throw new Error("Enter a positive amount with up to two decimal places.");return Number(s).toFixed(2);};
const dec=x=>mongoose.Types.Decimal128.fromString(x);
const audit=(u,action,type,id,summary,session)=>AuditEvent.create([{actorId:u._id,action,entityType:type,entityId:id,summary}],{session});
router.get("/dashboard",async(_q,s,n)=>{try{
 const [customers,suppliers,invoices,receipts,bills,vouchers,accounts]=await Promise.all([Customer.countDocuments(),Supplier.countDocuments(),Invoice.countDocuments(),Receipt.countDocuments(),SupplierBill.countDocuments(),PaymentVoucher.countDocuments(),Account.countDocuments()]);
 s.json({customers,suppliers,invoices,receipts,bills,vouchers,accounts});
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
 inv.status="posted";inv.postedAt=new Date();await inv.save({session});await audit(q.user,"invoice.posted","Invoice",inv._id,inv.number,session);result={invoice:inv,journal};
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
 if(d.invoiceId){const inv=await Invoice.findById(d.invoiceId).session(session);if(!inv||String(inv.customerId)!==d.customerId||inv.status!=="posted")throw new Error("Receipt invoice must be a posted invoice for this customer.");}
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
router.get("/journals",allow("superadmin","accountant","bursar","auditor","head"),async(_q,s,n)=>{try{s.json(await Journal.find().sort({date:-1}).limit(300));}catch(e){n(e);}});
router.get("/audit",allow("superadmin","accountant","bursar","auditor","head"),async(_q,s,n)=>{try{s.json(await AuditEvent.find().populate("actorId","name email").sort({occurredAt:-1}).limit(300));}catch(e){n(e);}});
export default router;