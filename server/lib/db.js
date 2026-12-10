import mongoose from "mongoose";
let cache=globalThis.__mlkErpMongo||(globalThis.__mlkErpMongo={conn:null,promise:null});
export async function connectDB(){
 if(cache.conn)return cache.conn;
 if(!process.env.MONGODB_URI)throw new Error("MONGODB_URI is not configured.");
 if(!cache.promise)cache.promise=mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000}).then(x=>x).catch(e=>{cache.promise=null;throw e;});
 cache.conn=await cache.promise;return cache.conn;
}