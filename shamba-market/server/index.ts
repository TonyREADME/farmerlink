import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { router } from './routes.js';
import { pool } from './db/pool.js';
import { createRateLimiter, validateSecurityConfig } from './security.js';
import { authenticate } from './middleware/auth.js';
import { createConnectRouter } from './connect/connect-routes.js';
import { initializeConnectSocket } from './connect/connect-socket.js';

validateSecurityConfig();
const app=express();
const port=Number(process.env.PORT||4000);
app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:false}));
const corsOrigins=(process.env.CORS_ORIGIN||'http://localhost:5173,http://localhost:8080').split(',').map(v=>v.trim()).filter(Boolean);
app.use((req,res,next)=>{
  const origin=req.header('Origin');
  if(origin&&!corsOrigins.includes(origin)) return res.status(403).json({error:'Origin not allowed.'});
  next();
});
app.use(cors({origin:(origin,callback)=>{if(!origin||corsOrigins.includes(origin))return callback(null,true);callback(null,false);},credentials:true}));
app.use(express.json({limit:'1mb'}));
app.use('/api/auth/login',createRateLimiter({windowMs:15*60*1000,limit:10}));
app.use('/api',createRateLimiter({windowMs:60*1000,limit:300}));
const httpServer=createServer(app);
const connectSocket=initializeConnectSocket(httpServer,pool);
app.use('/api',router);
app.use('/api/connect',createConnectRouter(pool,authenticate,connectSocket));
app.use('/api',(_req,res)=>res.status(404).json({error:'API endpoint not found.'}));
const here=path.dirname(fileURLToPath(import.meta.url));
const dist=path.resolve(here,'../dist');
app.use(express.static(dist));
app.get('*',(_req,res)=>res.sendFile(path.join(dist,'index.html')));
const server=httpServer.listen(port,()=>console.log(`SHAMBA MARKET listening on ${port}`));
async function shutdown(signal:string){
  console.log(`Received ${signal}; shutting down.`);
  server.close(async()=>{await pool.end();process.exit(0);});
  setTimeout(()=>process.exit(1),10000).unref();
}
process.once('SIGTERM',()=>void shutdown('SIGTERM'));
process.once('SIGINT',()=>void shutdown('SIGINT'));
