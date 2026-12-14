const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const install = require('../routes/staffShifts');

test('worksite ownership, location gate and shift lifecycle', async t => {
  const db = new Database(':memory:');
  t.after(()=>db.close());
  let handler;
  install({post:(path,auth,fn)=>{handler=fn;}},{
    db, resolveWorkspace:req=>({storageKey:req.space}), canAccessWorkspace:()=>true,
    getTeamGrant:()=>({staffId:7}),
    loadWorkspaceMetaAsync:()=>({serialized:'{"staff":[{"id":7}]}'})
  });
  async function send(action,body={},id='worker',space='a') {
    const req={params:{accountId:'boss'},user:{id},space,body:{staff:7,action,...body}};
    const res={set(){},status(code){this.code=code;return this;},sendStatus(code){return code;},json(data){return data.error||data;}};
    return handler(req,res,e=>{throw e;});
  }
  const site={lat:35.7,lon:51.4,radius:150};
  const point={lat:35.7,lon:51.401,accuracy:10,timestamp:Date.now()};
  const photo='data:image/jpeg;base64,/9j/AAAA';
  const start=p=>send('start',{photo,point:p});
  assert.equal(await start(point),'unconfigured');
  assert.equal(await send('setWorksite',{site}),403);
  for(const bad of [{lat:91},{lon:181},{radius:0},{radius:5001},{lat:null}])
    assert.equal(await send('setWorksite',{site:{...site,...bad}},'boss'),400);
  assert.ok((await send('setWorksite',{site},'boss')).ok);
  assert.deepEqual((await send('worksite',{},'boss')).site,site);
  assert.equal(await send('start',{photo,point},'worker','b'),'unconfigured');
  assert.equal(await send('start',{photo,point,staff:8}),403);
  assert.equal(await start(),'stale');
  assert.equal(await start({...point,timestamp:Date.now()-61000}),'stale');
  assert.equal(await start({...point,lat:'35.7'}),'stale');
  assert.equal(await start({...point,accuracy:80}),'accuracy');
  assert.equal(await start({...point,accuracy:-1}),'accuracy');
  assert.equal(await start({...point,lat:35.71}),'outside');
  assert.ok((await send('checkLocation',{point})).ok);
  assert.equal(await start({...point,lon:51.41}),'outside');
  assert.equal(await send('start',{point}),400);
  assert.ok((await start(point)).ok);
  assert.equal(await start(point),409);
  const review={id:1,decision:'rejected'};
  assert.equal(await send('review',review),403);
  assert.ok((await send('review',review,'boss')).ok);
  assert.ok((await start(point)).ok);
  const {id}=(await send('list')).rows[0];
  assert.ok((await send('review',{id,decision:'approved'},'boss')).ok);
  assert.ok((await send('finish',{id,report:'done',evidence:[{name:'photo',data:photo},{name:'voice',data:'data:audio/webm;base64,AAAA'}]})).ok);
  const row=await send('detail',{id},'boss');
  assert.equal(row.decision,'approved');
  assert.ok(row.finished);
  assert.equal(JSON.parse(row.evidence).length,2);
});
