import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {connectDB} from "../lib/db.js";
import {User,Account} from "../models/index.js";
const starter=[["1000","Cash on Hand","asset"],["1010","Bank Account","asset"],["1100","Accounts Receivable Control","asset"],["2000","Accounts Payable Control","liability"],["3000","Accumulated Funds","equity"],["4000","School Fees Income","income"],["4100","Other Income","income"],["5000","Teaching and Learning Expenses","expense"],["5100","Administration Expenses","expense"],["5200","Utilities Expenses","expense"]];
try{await connectDB();const email=String(process.env.ADMIN_EMAIL||"").toLowerCase().trim(),password=String(process.env.ADMIN_PASSWORD||"");if(!email||password.length<12)throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters) in .env.");
if(!await User.findOne({email}))await User.create({name:process.env.ADMIN_NAME||"ERP Administrator",email,passwordHash:await bcrypt.hash(password,12),role:"superadmin"});
for(const [code,name,type] of starter)await Account.updateOne({code},{$setOnInsert:{code,name,type}},{upsert:true});
console.log("ERP administrator and starter chart of accounts are ready.");
}catch(e){console.error(e);process.exitCode=1;}finally{await mongoose.disconnect();}