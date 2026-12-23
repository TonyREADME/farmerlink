import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
export type Role = 'customer' | 'seller' | 'delivery' | 'admin';
export interface AuthUser { id: number; role: Role; email: string; name: string; status?: 'active'|'pending'|'suspended' }
declare global { namespace Express { interface Request { user?: AuthUser } } }
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'], issuer: 'shamba-market' }) as AuthUser;
    const account=await pool.query('SELECT role,status FROM users WHERE id=$1',[req.user.id]);
    if(!account.rowCount) return res.status(401).json({error:'Account no longer exists.'});
    if(account.rows[0].status==='suspended') return res.status(403).json({error:'This account is suspended.'});
    if(account.rows[0].role!==req.user.role) return res.status(401).json({error:'Session role is no longer valid.'});
    req.user.status=account.rows[0].status;
    next();
  } catch (error:any) { return res.status(401).json({ error: 'Session expired. Please sign in again.' }); }
}
export function allow(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    next();
  };
}

export function allowActiveSeller(req: Request, res: Response, next: NextFunction) {
  if(req.user?.role!=='seller'||req.user.status!=='active'){
    return res.status(403).json({error:'Your seller account is awaiting approval.'});
  }
  next();
}
