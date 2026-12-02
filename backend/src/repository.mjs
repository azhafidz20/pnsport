import {dbError} from './errors.mjs';
export class SupabaseRepository{
 constructor(client){this.db=client;}
 async result(query){const {data,error}=await query;if(error)throw dbError(error);return data;}
 rpc(name,args){return this.result(this.db.rpc(name,args));}
 profile(id){return this.result(this.db.from('profiles').select('*').eq('id',id).single());}
 async admin(id){const row=await this.result(this.db.from('admin_users').select('user_id').eq('user_id',id).maybeSingle());return !!row;}
 async username(name){const row=await this.result(this.db.from('profiles').select('id').eq('username',name).maybeSingle());return row?.id;}
 updateName(id,name){return this.result(this.db.from('profiles').update({display_name:name}).eq('id',id).select().single());}
 reserveRoute(args){return this.rpc('reserve_route',args);}
 completeRoute(args){return this.rpc('complete_route',args);}
 route(id,owner){return this.result(this.db.from('routes').select('*').eq('id',id).eq('owner_id',owner).maybeSingle());}
 patchRoute(id,fields){return this.result(this.db.from('routes').update(fields).eq('id',id).select().single());}
 order(id,owner){let q=this.db.from('orders').select('*').eq('id',id);if(owner)q=q.eq('owner_id',owner);return this.result(q.maybeSingle());}
 orderByRef(ref){return this.result(this.db.from('orders').select('*').eq('public_id',ref).maybeSingle());}
 beginOrder(args){return this.rpc('begin_order',args);}
 patchOrder(id,fields){return this.result(this.db.from('orders').update({...fields,updated_at:new Date().toISOString()}).eq('id',id).select().single());}
 acquire(id,owner,token){return this.rpc('acquire_order',{p_id:id,p_owner:owner,p_token:token});}
 release(id,token){return this.rpc('release_order',{p_id:id,p_token:token});}
 applyPayment(args){return this.rpc('apply_payment',args);}
 redeem(args){return this.rpc('redeem_voucher',args);}
 rate(key,limit,seconds){return this.rpc('take_rate_limit',{p_key:key,p_limit:limit,p_seconds:seconds});}
 async history(owner){const [routes,orders]=await Promise.all([this.result(this.db.from('routes').select('*').eq('owner_id',owner).not('uploaded_at','is',null).is('history_deleted_at',null).order('created_at',{ascending:false}).limit(100)),this.result(this.db.from('orders').select('*').eq('owner_id',owner).is('history_deleted_at',null).order('created_at',{ascending:false}).limit(100))]);return {routes,orders};}
 async audit(actor,event,target){await this.result(this.db.from('audit_events').insert({actor_id:actor,event,target_id:target}));}
 async adminOrders(search='',page=0){let q=this.db.from('orders').select('*').order('created_at',{ascending:false}).range(page*30,page*30+29);if(search)q=q.ilike('public_id','%'+search.replace(/[^a-zA-Z0-9-]/g,'')+'%');const orders=await this.result(q);const ids=[...new Set(orders.map(o=>o.owner_id))];const profiles=ids.length?await this.result(this.db.from('profiles').select('id,username,display_name').in('id',ids)):[];return orders.map(o=>({...o,profile:profiles.find(p=>p.id===o.owner_id)}));}
 vouchers(){return this.result(this.db.from('vouchers').select('id,code_hint,max_uses,uses,per_user_limit,expires_at,revoked_at,created_at').order('created_at',{ascending:false}).limit(100));}
 createVoucher(row){return this.result(this.db.from('vouchers').insert(row).select('id,code_hint,max_uses,per_user_limit,expires_at').single());}
 revokeVoucher(id){return this.result(this.db.from('vouchers').update({revoked_at:new Date().toISOString()}).eq('id',id).select('id').single());}
 pendingPayments(){return this.result(this.db.from('orders').select('*').not('charge_attempted_at','is',null).in('status',['pending','preparing']).is('history_deleted_at',null).order('last_payment_check',{ascending:true,nullsFirst:true}).limit(20));}
 async cleanupRows(now){const [routes,orders]=await Promise.all([this.result(this.db.from('routes').select('*').not('object_path','is',null).or(`file_expires_at.lte.${now},history_deleted_at.not.is.null,file_state.eq.invalid`).limit(30)),this.result(this.db.from('orders').select('*').not('object_path','is',null).or(`file_expires_at.lte.${now},history_deleted_at.not.is.null,status.eq.refunded`).limit(30))]);return {routes,orders};}
 async cleanupRates(){await this.result(this.db.from('api_rate_limits').delete().lt('window_start',new Date(Date.now()-2*86400000).toISOString()));}
}
