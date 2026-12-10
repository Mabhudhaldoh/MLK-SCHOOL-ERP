import {Router} from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import {connectDB} from "../lib/db.js";
import {User} from "../models/index.js";
const router=Router(),limiter=rateLimit({windowMs:900000,limit:10});
router.post("/login",limiter,async(req,res,next)=>{try{
 await connectDB();const email=String(req.body.email||"").trim().toLowerCase(),password=String(req.body.password||"");
 const user=await User.findOne({email});if(!user||!user.active||!(await bcrypt.compare(password,user.passwordHash)))return res.status(401).json({message:"Invalid email or password."});
 const token=jwt.sign({sub:user._id.toString(),role:user.role},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||"8h"});
 res.json({token,user:{id:user._id,name:user.name,email:user.email,role:user.role}});
 }catch(e){next(e);}});
export default router;