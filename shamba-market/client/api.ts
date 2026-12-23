const TOKEN_KEY='shamba_token';
export const getToken=()=>localStorage.getItem(TOKEN_KEY);
export const setToken=(token:string)=>localStorage.setItem(TOKEN_KEY,token);
export const clearToken=()=>localStorage.removeItem(TOKEN_KEY);
export async function api<T=any>(path:string,options:RequestInit={}):Promise<T>{
  const token=getToken();
  const res=await fetch(`/api${path}`,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{ } ),...(options.headers||{})}});
  const data=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(data.error||'Something went wrong.');
  return data as T;
}
