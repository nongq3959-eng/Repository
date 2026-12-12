(function(){
  if(!window.SisbawCore||typeof THREE==='undefined')return;
  const {state,defaultOutfit,refreshDressUI,bcast}=window.SisbawCore;

  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x0ea5e9);
  scene.fog=new THREE.Fog(0x0ea5e9,45,130);

  const camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.1,220);
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  renderer.shadowMap.enabled=true;
  document.body.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff,0x1e293b,1.05));
  const dir=new THREE.DirectionalLight(0xfffbeb,1.15);
  dir.position.set(16,28,14);
  dir.castShadow=true;
  scene.add(dir);

  const arenaGroup=new THREE.Group();
  scene.add(arenaGroup);
  const colliders=[],coins=[],spawnPos=new THREE.Vector3(0,0,6);
  let checkpoint=spawnPos.clone(),gotCp=false,stageTxt='ด่าน: จุดเริ่มต้น',coinCount=0,hp=100,kills=0,slashTimer=0,slashCooldown=0;

  function clearArena(){
    while(arenaGroup.children.length)arenaGroup.remove(arenaGroup.children[0]);
    colliders.length=0;coins.length=0;coinCount=0;
  }
  function addPlat(x,y,z,w,h,d,hex,opts={}){
    const m=new THREE.Mesh(
      new THREE.BoxGeometry(w,h,d),
      new THREE.MeshStandardMaterial({color:hex,roughness:.65,emissive:opts.emissive||0,emissiveIntensity:opts.emissive?.25:0})
    );
    m.position.set(x,y,z);m.receiveShadow=m.castShadow=true;
    arenaGroup.add(m);
    colliders.push({minX:x-w/2,maxX:x+w/2,minY:y-h/2,maxY:y+h/2,minZ:z-d/2,maxZ:z+d/2,stage:opts.stage||null,cp:opts.cp||null});
  }
  function refreshHud(){
    if(state.gameMode==='sword')stageBadge.textContent=`${stageTxt} • HP: ${hp} • ชนะ: ${kills}`;
    else stageBadge.textContent=`${stageTxt} • เหรียญ: ${coinCount}/${coins.length}`;
  }

  function makeTag(txt){
    const cv=document.createElement('canvas');cv.width=256;cv.height=64;
    const ctx=cv.getContext('2d');
    ctx.fillStyle='rgba(15,23,42,.82)';ctx.beginPath();ctx.roundRect(12,10,232,44,14);ctx.fill();
    ctx.font='bold 24px sans-serif';ctx.fillStyle='#f8fafc';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(txt||'ผู้เยี่ยมชม',128,33);
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),transparent:true,depthTest:false}));
    sp.scale.set(2.4,.6,1);sp.position.set(0,3.25,0);return sp;
  }

  function makeChar(name,cfg,showSword=false){
    const o={...defaultOutfit(),...(cfg||{})},g=new THREE.Group();
    const mats={
      head:new THREE.MeshStandardMaterial({color:o.head}),
      torso:new THREE.MeshStandardMaterial({color:o.torso}),
      arms:new THREE.MeshStandardMaterial({color:o.arms}),
      legs:new THREE.MeshStandardMaterial({color:o.legs})
    };
    const addBox=(w,h,d,x,y,z,mat,p=g)=>{
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
      m.position.set(x,y,z);m.castShadow=true;p.add(m);return m;
    };
    const piv=(x,y)=>{const p=new THREE.Group();p.position.set(x,y,0);g.add(p);return p;};
    addBox(1.0,1.1,.55,0,1.45,0,mats.torso);
    addBox(.85,.85,.85,0,2.45,0,mats.head);
    const em=new THREE.MeshBasicMaterial({color:0x0f172a});
    [-.2,.2].forEach(ex=>{const e=new THREE.Mesh(new THREE.BoxGeometry(.14,.14,.06),em);e.position.set(ex,2.5,.44);g.add(e);});
    const la=piv(-.72,1.9);addBox(.4,1.0,.45,0,-.4,0,mats.arms,la);
    const ra=piv(.72,1.9);addBox(.4,1.0,.45,0,-.4,0,mats.arms,ra);
    const blade=new THREE.Mesh(
      new THREE.BoxGeometry(.14,1.75,.22),
      new THREE.MeshStandardMaterial({color:0xe2e8f0,metalness:.6,roughness:.25})
    );
    blade.position.set(0,-.85,.55);blade.rotation.x=Math.PI/2;blade.visible=!!showSword;
    ra.add(blade);
    const ll=piv(-.26,.9);addBox(.45,.9,.5,0,-.45,0,mats.legs,ll);
    const rl=piv(.26,.9);addBox(.45,.9,.5,0,-.45,0,mats.legs,rl);
    g.add(makeTag(name));scene.add(g);
    return{g,mats,blade,la,ra,ll,rl,cycle:0,tPos:null,tYaw:0};
  }

  const myChar=makeChar('ผู้เยี่ยมชม',state.outfit,false),remotes=new Map();
  function applyChar(ch,name,cfg){
    const o={...defaultOutfit(),...(cfg||{})};
    ch.mats.head.color.set(o.head);ch.mats.torso.color.set(o.torso);
    ch.mats.arms.color.set(o.arms);ch.mats.legs.color.set(o.legs);
    const old=ch.g.children.find(x=>x.isSprite);if(old)ch.g.remove(old);
    ch.g.add(makeTag(name||'ผู้เยี่ยมชม'));
  }
  function updateBlades(){
    const show=state.gameMode==='sword';
    myChar.blade.visible=show;
    remotes.forEach(e=>{e.ch.blade.visible=e.mode?(e.mode==='sword'):show;});
  }

  const pos=spawnPos.clone();let velY=0,onGround=false,yaw=0,pitch=.35;
  function setupArena(){
    clearArena();hp=100;checkpoint=spawnPos.clone();gotCp=false;pos.copy(spawnPos);velY=0;
    if(state.gameMode==='sword'){
      slashBtn.style.display='inline-flex';stageTxt='⚔️ สนามต่อสู้ดาบ';
      addPlat(0,-1,0,34,2,34,0x334155,{stage:'⚔️ สนามต่อสู้ดาบ'});
      addPlat(-8,1.2,-6,6,1,6,0xef4444,{stage:'⚔️ แท่นสูงซ้าย'});
      addPlat(8,1.2,-6,6,1,6,0x3b82f6,{stage:'⚔️ แท่นสูงขวา'});
      addPlat(0,2.2,-12,7,1,7,0xf59e0b,{stage:'⚔️ แท่นกลางสนาม'});
    } else {
      slashBtn.style.display='none';stageTxt='ด่าน: จุดเริ่มต้น';
      addPlat(0,-1,4,24,2,22,0x22c55e,{stage:'ด่าน: จุดเริ่มต้น'});
      addPlat(0,.6,-9,6,1,6,0xf59e0b,{stage:'ด่าน: แท่นกระโดด 1'});
      addPlat(4.5,1.8,-15,5.5,1,5.5,0x3b82f6,{stage:'ด่าน: แท่นกระโดด 2'});
      addPlat(0,3.0,-21,5.5,1,5.5,0xa855f7,{stage:'ด่าน: แท่นกระโดด 3'});
      addPlat(-4.5,4.2,-27,5.5,1,5.5,0xec4899,{stage:'ด่าน: จุดเช็กพอยต์กลางด่าน!',cp:new THREE.Vector3(-4.5,4.7,-27)});
      addPlat(0,5.4,-34,6,1,6,0x14b8a6,{stage:'ด่าน: ทางขึ้นเส้นชัย'});
      addPlat(0,6.8,-42,8,1.2,8,0xfacc15,{emissive:0xf59e0b,stage:'🏆 ถึงแท่นสีทองเส้นชัยแล้ว!'});
      [[0,1.6,2],[0,2.2,-9],[4.5,3.4,-15],[0,4.6,-21],[-4.5,5.8,-27],[0,7.0,-34]].forEach(([x,y,z])=>{
        const m=new THREE.Mesh(
          new THREE.OctahedronGeometry(.55,0),
          new THREE.MeshStandardMaterial({color:0xfde047,emissive:0xf59e0b,emissiveIntensity:.35})
        );
        m.position.set(x,y,z);m.castShadow=true;arenaGroup.add(m);
        coins.push({m,pos:new THREE.Vector3(x,y,z),done:false});
      });
    }
    updateBlades();refreshHud();
  }

  window.selectGameMode=m=>{
    state.gameMode=m==='sword'?'sword':'platform';
    gameModePlatform.classList.toggle('active',state.gameMode==='platform');
    gameModeSword.classList.toggle('active',state.gameMode==='sword');
    setupArena();
  };

  function updateRoomHud(){roomBadge.innerHTML=`<b>${state.roomLbl}</b> • ผู้เล่นในฉาก: <span id="peerCount">${1+remotes.size}</span>`;}
  function clearRemotes(){remotes.forEach(e=>scene.remove(e.ch.g));remotes.clear();updateRoomHud();}
  function dropRemote(id){const e=remotes.get(id);if(e){scene.remove(e.ch.g);remotes.delete(id);updateRoomHud();}}
  function applyRemote(m){
    if(!m||!m.id||m.id===(state.peer&&state.peer.id))return;
    const rm=m.mode==='sword'?'sword':'platform',sig=JSON.stringify({n:m.name,o:m.outfit});
    let e=remotes.get(m.id);
    if(!e){e={ch:makeChar(m.name||'ผู้เยี่ยมชม',m.outfit,rm==='sword'),mv:false,gr:true,sig,mode:rm};remotes.set(m.id,e);updateRoomHud();}
    else if(e.sig!==sig){e.sig=sig;applyChar(e.ch,m.name,m.outfit);}
    e.mode=rm;e.ch.blade.visible=(rm==='sword');
    e.ch.tPos=new THREE.Vector3(m.x,m.y,m.z);e.ch.tYaw=m.rotY||0;e.mv=!!m.moving;e.gr=m.grounded!==false;
  }

  function onHit(dmg,attackerId){
    if(state.gameMode!=='sword'||hp<=0)return;
    hp=Math.max(0,hp-dmg);refreshHud();
    if(hp<=0){
      if(attackerId&&state.clientConn&&state.clientConn.open)try{state.clientConn.send({type:'ko',killerId:attackerId});}catch(_){}
      if(attackerId&&state.isHost)bcast({type:'ko',killerId:attackerId});
      hp=100;pos.copy(spawnPos);velY=0;refreshHud();
    }
  }
  const addKill=()=>{kills++;refreshHud();};
  const setDisconnectMsg=msg=>{stageTxt=msg;refreshHud();};

  function enterWorld(lbl,inR){
    if(!state.currentId)return;state.isInRoom=!!inR;refreshDressUI();state.roomLbl=lbl;
    applyChar(myChar,state.currentId,state.outfit);
    lobbyOverlay.style.display='none';wardrobeOverlay.style.display='none';
    hud.style.display='flex';controls.style.display='flex';
    setupArena();updateRoomHud();
  }
    const keys={up:0,down:0,left:0,right:0},hw=.45,hd=.35,spd=8.0,jmp=11.8,grav=28;
  function resetPlayer(){hp=100;kills=0;checkpoint=spawnPos.clone();gotCp=false;pos.copy(spawnPos);velY=0;onGround=false;refreshHud();}
  respawnBtn.onclick=resetPlayer;
  const doJump=()=>{if(onGround){velY=jmp;onGround=false;}};

  function triggerSlash(){
    if(state.gameMode!=='sword'||slashCooldown>0)return;
    slashTimer=.22;slashCooldown=.45;
    const fx=Math.sin(myChar.g.rotation.y),fz=Math.cos(myChar.g.rotation.y);
    remotes.forEach((e,rid)=>{
      if(!e.ch.tPos)return;
      const dx=e.ch.tPos.x-pos.x,dz=e.ch.tPos.z-pos.z,dist=Math.hypot(dx,dz);
      if(dist<3.4&&(((dx/(dist||1))*fx+(dz/(dist||1))*fz)>0.15)){
        const pkt={type:'hit',targetId:rid,attackerId:state.peer&&state.peer.id,dmg:25};
        if(state.isHost)bcast(pkt);else if(state.clientConn&&state.clientConn.open)try{state.clientConn.send(pkt);}catch(_){}
      }
    });
  }
  slashBtn.onpointerdown=e=>{e.preventDefault();triggerSlash();};

  addEventListener('keydown',e=>{
    const k=e.key.toLowerCase();
    if(k==='w'||e.key==='ArrowUp')keys.up=1;if(k==='s'||e.key==='ArrowDown')keys.down=1;
    if(k==='a'||e.key==='ArrowLeft')keys.left=1;if(k==='d'||e.key==='ArrowRight')keys.right=1;
    if(e.code==='Space'){e.preventDefault();doJump();}if(k==='f'||k==='j')triggerSlash();
  });
  addEventListener('keyup',e=>{
    const k=e.key.toLowerCase();
    if(k==='w'||e.key==='ArrowUp')keys.up=0;if(k==='s'||e.key==='ArrowDown')keys.down=0;
    if(k==='a'||e.key==='ArrowLeft')keys.left=0;if(k==='d'||e.key==='ArrowRight')keys.right=0;
  });
  [['btnUp','up'],['btnDown','down'],['btnLeft','left'],['btnRight','right']].forEach(([id,p])=>{
    const el=document.getElementById(id);
    el.onpointerdown=e=>{e.preventDefault();keys[p]=1;};
    el.onpointerup=el.onpointerleave=el.onpointercancel=()=>{keys[p]=0;};
  });
  jumpBtn.onpointerdown=e=>{e.preventDefault();doJump();};

  let dragId=null,lx=0,ly=0;
  renderer.domElement.onpointerdown=e=>{if(dragId===null){dragId=e.pointerId;lx=e.clientX;ly=e.clientY;}};
  addEventListener('pointermove',e=>{
    if(e.pointerId!==dragId)return;
    yaw-=(e.clientX-lx)*.007;pitch=Math.max(.08,Math.min(1.15,pitch+(e.clientY-ly)*.006));
    lx=e.clientX;ly=e.clientY;
  });
  addEventListener('pointerup',e=>{if(e.pointerId===dragId)dragId=null;});

  function hitX(){for(const b of colliders)if(pos.y+2.2>b.minY&&pos.y<b.maxY&&pos.x+hw>b.minX&&pos.x-hw<b.maxX&&pos.z+hd>b.minZ&&pos.z-hd<b.maxZ)pos.x=pos.x<(b.minX+b.maxX)/2?b.minX-hw:b.maxX+hw;}
  function hitZ(){for(const b of colliders)if(pos.y+2.2>b.minY&&pos.y<b.maxY&&pos.x+hw>b.minX&&pos.x-hw<b.maxX&&pos.z+hd>b.minZ&&pos.z-hd<b.maxZ)pos.z=pos.z<(b.minZ+b.maxZ)/2?b.minZ-hd:b.maxZ+hd;}
  function anim(ch,mv,gr,dt,slashing=false){
    if(!gr){ch.ll.rotation.x=-.45;ch.rl.rotation.x=.35;ch.la.rotation.x=.6;ch.ra.rotation.x=.6;}
    else if(mv){ch.cycle+=dt*11;const s=Math.sin(ch.cycle)*.65;ch.ll.rotation.x=s;ch.rl.rotation.x=-s;ch.la.rotation.x=-s*.8;ch.ra.rotation.x=slashing?-1.3:s*.8;}
    else{ch.ll.rotation.x*=.8;ch.rl.rotation.x*=.8;ch.la.rotation.x*=.8;ch.ra.rotation.x=slashing?-1.3:ch.ra.rotation.x*.8;}
  }

  let prev=performance.now(),lastSend=0;
  function loop(now){
    requestAnimationFrame(loop);
    const dt=Math.min(.05,(now-prev)/1000);prev=now;
    if(slashTimer>0)slashTimer=Math.max(0,slashTimer-dt);
    if(slashCooldown>0)slashCooldown=Math.max(0,slashCooldown-dt);

    if(state.gameMode==='platform'){
      for(const c of coins){
        if(c.done)continue;c.m.rotation.y+=dt*2.5;
        const dx=pos.x-c.pos.x,dy=(pos.y+1.4)-c.pos.y,dz=pos.z-c.pos.z;
        if(dx*dx+dy*dy+dz*dz<2.7){c.done=true;c.m.visible=false;coinCount++;refreshHud();}
      }
    }
    const fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
    let wx=(keys.up-keys.down)*fx+(keys.right-keys.left)*rx,wz=(keys.up-keys.down)*fz+(keys.right-keys.left)*rz;
    const len=Math.hypot(wx,wz),mv=len>.001;
    if(mv){wx/=len;wz/=len;pos.x+=wx*spd*dt;hitX();pos.z+=wz*spd*dt;hitZ();myChar.g.rotation.y=Math.atan2(wx,wz);}

    const py=pos.y;velY-=grav*dt;pos.y+=velY*dt;onGround=false;
    for(const b of colliders)if(pos.x+hw>b.minX&&pos.x-hw<b.maxX&&pos.z+hd>b.minZ&&pos.z-hd<b.maxZ&&velY<=0&&py>=b.maxY-.15&&pos.y<=b.maxY){
      pos.y=b.maxY;velY=0;onGround=true;
      if(state.gameMode==='platform'){
        if(b.cp){checkpoint.copy(b.cp);gotCp=true;}
        if(b.stage){stageTxt=b.stage;refreshHud();}
        else if(gotCp){stageTxt='ด่าน: โซนหลังเช็กพอยต์';refreshHud();}
      }
    }
    if(pos.y<-16)resetPlayer();

    myChar.g.position.copy(pos);
    anim(myChar,mv,onGround,dt,slashTimer>0);
    remotes.forEach(e=>{
      if(e.ch.tPos)e.ch.g.position.lerp(e.ch.tPos,Math.min(1,dt*14));
      e.ch.g.rotation.y=e.ch.tYaw;
      anim(e.ch,e.mv,e.gr,dt,false);
    });

    if(now-lastSend>65){
      lastSend=now;
      const pkt={
        type:'state',id:(state.peer&&state.peer.id)||'local',
        name:state.currentId||'ผู้เยี่ยมชม',mode:state.gameMode,outfit:{...state.outfit},
        x:+pos.x.toFixed(2),y:+pos.y.toFixed(2),z:+pos.z.toFixed(2),
        rotY:+myChar.g.rotation.y.toFixed(2),moving:mv,grounded:onGround
      };
      if(state.isHost)bcast(pkt);
      else if(state.clientConn&&state.clientConn.open)try{state.clientConn.send(pkt);}catch(_){}
    }

    const dist=9.5;
    camera.position.set(
      pos.x+Math.sin(yaw)*Math.cos(pitch)*dist,
      pos.y+2+Math.sin(pitch)*dist,
      pos.z+Math.cos(yaw)*Math.cos(pitch)*dist
    );
    camera.lookAt(pos.x,pos.y+1.6,pos.z);
    renderer.render(scene,camera);
  }

  addEventListener('resize',()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
  });

  window.SisbawGame={
    applyLocalChar:(n,o)=>applyChar(myChar,n,o),
    enterWorld,
    clearRemotes,
    dropRemote,
    applyRemote,
    updateRoomHud,
    onHit,
    addKill,
    setDisconnectMsg,
    resetPlayer
  };
  requestAnimationFrame(loop);
})();
      
