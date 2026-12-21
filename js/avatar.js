/* KU mascot. All geometry is in local units with the soles at y=0 and the face toward +z. */
(() => {
  'use strict';
  // Original plate number, garment, contrast color, workshop, accessory.
  const colleges = {
    문과대학: [1, 0x385c70, 0xee995f, 'books', '독서가 쿠 · 안경과 책'],
    이과대학: [2, 0x3371a7, 0x8ad4ff, 'atom', '탐구 쿠 · 원자 모형'],
    건축대학: [3, 0x839853, 0xf8f9f2, 'build', '건축가 쿠 · 도면과 안전모'],
    공과대학: [4, 0x076c50, 0xffad22, 'tool', '엔지니어 쿠 · 안전모와 렌치'],
    사회과학대학: [5, 0xa68063, 0xf8c149, 'idea', '분석가 쿠 · 전구와 차트'],
    경영대학: [6, 0x243c57, 0x64bf72, 'suit', '경영인 쿠 · 정장과 서류가방'],
    KU융합과학기술원: [7, 0x1883a1, 0xff696b, 'lab', '연구원 쿠 · 고글과 플라스크'],
    상허생명과학대학: [8, 0x278059, 0x93d33a, 'plant', '생명과학 쿠 · 고글과 새싹'],
    수의과대학: [9, 0x1ca594, 0x42d4d2, 'vet', '수의사 쿠 · 가운과 청진기'],
    예술디자인대학: [10, 0x783f5b, 0xd40c39, 'paint', '예술가 쿠 · 베레모와 팔레트'],
    사범대학: [11, 0x075f41, 0xff9d5b, 'teach', '선생님 쿠 · 분필과 칠판'],
    부동산과학원: [12, 0x44596e, 0xdea633, 'estate', '공간 기획 쿠 · 집과 열쇠'],
    KU혁신공유대학: [13, 0x56489b, 0x2be8d4, 'xr', '실감미디어 쿠 · XR 헤드셋']
  };
  const entry = college => Object.hasOwn(colleges, college) ? colleges[college] : colleges['공과대학'];
  const art = window.KUArt || {};
  const image = college => art.college?.[entry(college)[0] - 1] || '';
  const growth = phase => art.growth?.[phase - 1] || '';
  const stageThumb = (college, phase) => (Number(phase) === 4 ? (image(college) || growth(4)) : growth(phase));
  const theme = college => entry(college)[4];
  const stage = level => level >= 15 ? 5 : level >= 10 ? 4 : level >= 6 ? 3 : level >= 3 ? 2 : 1;
  const views = new WeakMap();
  const PI = Math.PI, TAU = 2 * PI;
  const honey = 0xf9b742, horn = 0xfff1d0, cream = 0xffedcb;
  const brown = 0x563725, gold = 0xf8b326, white = 0xfffefd, green = 0x00603b;

  function build(T, college, phase, redraw) {
    const [, cloth, accent, mode] = entry(college);
    const mature = phase >= 4;
    const graduate = phase === 5;
    const infant = phase === 1;
    const resources = new Set(), materials = new Map();
    const keep = obj => { resources.add(obj); return obj; };
    const ballGeo = keep(new T.SphereGeometry(1, 24, 16));
    const smoothGeo = keep(new T.SphereGeometry(1, 64, 48));
    const boxGeo = keep(new T.BoxGeometry());
    const material = color => {
      if (color?.isMaterial) return color;
      if (!materials.has(color)) {
        materials.set(color, keep(new T.MeshStandardMaterial({color, roughness: .76, metalness: color === gold ? .24 : .02})));
      }
      return materials.get(color);
    };
    const flat = (color, opacity = 1) => keep(new T.MeshBasicMaterial({
      color, transparent: opacity !== 1, opacity, depthWrite: opacity === 1, side: T.DoubleSide
    }));
    const place = (parent, object, x=0, y=0, z=0) => {
      parent.add(object);
      object.position.set(x, y, z);
      return object;
    };
    const group = (p, ...xyz) => place(p, new T.Group(), ...xyz);
    function mesh(parent, geo, color, ...xyz) {
      return place(parent, new T.Mesh(keep(geo), material(color)), ...xyz);
    }
    function oval(p, c, x,y,z, w,h,d) {
      const m = mesh(p, w>.33 && h>.25 ? smoothGeo : ballGeo, c, x,y,z);
      m.scale.set(w,h,d);
      return m;
    }
    function box(p, c, x,y,z, w,h,d) {
      const m = mesh(p, boxGeo, c, x,y,z);
      m.scale.set(w,h,d);
      return m;
    }
    const cone = (p,c,x,y,z,top,bottom,h,n=28) =>
      mesh(p, new T.CylinderGeometry(top,bottom,h,n), c,x,y,z);
    const ring = (p,c,x,y,z,r,width) =>
      mesh(p,new T.TorusGeometry(r,width,8,40),c,x,y,z);
    // Smooth paths with round ends for facial features, straps and the tail.
    function line(p,c,r,...points) {
      const spline = new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
      const m = mesh(p,new T.TubeGeometry(spline, Math.max(8,points.length*4), r, 7, false),c);
      oval(p,c,...points[0],r,r,r);
      oval(p,c,...points.at(-1),r,r,r);
      return m;
    }
    // Planar cutouts for lapels, insignia, shirt and a hip-length cape.
    function panel(p,c,z,points,thickness=.024) {
      const shape = new T.Shape(points.map(a=>new T.Vector2(...a)));
      shape.closePath();
      return mesh(p,new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false}), c,0,0,z);
    }
    function star(p,c,x,y,z,size) {
      const m = group(p,x,y,z);
      panel(m,c,0,Array.from({length:8},(_,i)=>{
        const a=i*PI/4, r=size*(i%2 ? .32 : 1);
        return [Math.cos(a)*r, Math.sin(a)*r*1.3];
      }));
      return m;
    }
    const root = new T.Group();
    const pedestal = group(root);
    const body = group(root);
    const halo = group(root);
    const skin = phase===1 ? 0xffc555 : honey;
    const torsoHeight = [.0,.78,.89,.98,1.04,1.1][phase];
    const torso = group(body);
    torso.scale.y=torsoHeight;
    const pose = group(body, 0, 1.012 + 1.119 * torsoHeight, 0);
    const scale = [0,1.03,1.01,1,.98,.96][phase];
    pose.scale.setScalar(scale);

    // Three concentric bevels keep the feet readable with a transparent renderer.
    cone(pedestal, cloth,0,-.096,0,1.36,1.31,.16,64);
    cone(pedestal, mature ? gold : accent,0,-.037,0,1.384,1.384,.039,64);
    cone(pedestal, 0xa4e0c1,0,.001,0,1.31,1.373,.055,64);
    ring(pedestal,white,0,.035,0,1.2,.016).rotation.x=PI/2;
    for (let i=1;i<=phase;i++) {
      const a=(i-(phase+1)*.5)*.128;
      oval(pedestal,gold,Math.sin(a)*1.346,-.093,Math.cos(a)*1.346,.033,.032,.03);
    }
    const shade=flat(0x174834,.13);
    oval(pedestal,shade,0,.036,.04,.98,.009,.54);
    oval(pedestal,shade,0,.047,.035,.74,.01,.42);

    // The head has a broad lower cheek and a nearly flat chin like the printed KU character.
    const headGeo = new T.SphereGeometry(1, 72, 54);
    const coords=headGeo.attributes.position;
    for(let i=0;i<coords.count;i++) {
      const y=coords.getY(i), factor=1-.105*y;
      coords.setXYZ(i,coords.getX(i)*1.102*factor, y<0 ? y*(1-.06*y) : y, coords.getZ(i)*.9*factor);
    }
    headGeo.computeVertexNormals();
    mesh(pose,headGeo,skin);
    oval(pose,cream,0,-.431,.292,1.045,.615,.749);
    const eyes = [];
    for (const s of [-1,1]) {
      const ear=group(pose,s*1.07,.43,.005);
      ear.rotation.z=-s*.30;
      oval(ear,skin,0,0,0,.355,.166,.185);
      oval(ear,0xec9145,.037*s,-.02,.085,.252,.101,.106);
      const hornBase = group(pose,s*.662,.751,-.073);
      hornBase.rotation.z = -s*.55;
      cone(hornBase, horn,0,.08,0,.067,.164,.44);
      oval(hornBase,horn,0,.289,0,.067,.07,.067);
      for(const y of [.147,.226])cone(hornBase,0xb88754,0,y,0,.104-(y-.147)*.21,.113-(y-.147)*.21,.027);
      const eye = group(pose,s*.36,.112,.845);
      eye.rotation.y=s*.24;
      oval(eye,brown,0,0,0,.086,.166,.051);
      oval(eye,white,-.014,.067,.047,.037,.051,.012);
      eyes.push(eye);
      oval(pose,0xfa9670,s*.644,-.077,.74,.146,.055,.044).rotation.y=s*.54;
      line(pose,brown,.018,[s*.316,.475,.736],[s*.411,.508,.69],[s*.514,.448,.673]);
      oval(pose,brown,s*.188,-.055,.935,.036,.026,.025).rotation.z=-s*.46;
    }
    if (infant) {
      oval(pose,0x87be30,0,-.28,1.031,.219,.139,.048);
      oval(pose,0xffec37,0,-.28,1.094,.095,.095,.055);
      line(pose,brown,.022,[-.02,.75,.58],[-.115,.628,.682],[-.02,.575,.733],[.045,.611,.716],[-.009,.656,.693]);
    } else {
      line(pose,brown,.022,[-.232,-.236,.990],[-.13,-.297,1.018],[0,-.315,1.035],[.13,-.297,1.018],[.232,-.236,.990]);
      line(pose,0x93542c,.019,[-.14,.68,.635],[-.061,.59,.717],[.061,.56,.735],[.032,.691,.63]);
    }
    // Recessed frames leave space for the eyes against the rounded muzzle.
    if (['books','tool','vet','suit','estate','idea'].includes(mode)) {
      for(const s of [-1,1]) {
        if(['idea','suit','estate'].includes(mode)){
          for(const y of [-.101,.333]) box(pose,brown,s*.368,y,.969,.594,.03,.032);
          for(const x of [.084,.652]) box(pose,brown,s*x,.116,.969,.033,.45,.033);
        } else ring(pose,brown,s*.366,.112,.966,.3,.02);
        line(pose,brown,.022,[s*.66,.153,.962],[s*1.04,.143,.297],[s*1.078,.167,-.071]);
      }
      line(pose,brown,.022,[-.066,.127,.96],[0,.146,.985],[.066,.127,.96]);
    }
    if (['build','tool'].includes(mode)) {
      const helmet=group(pose,0,.581,0);
      const cap=mode==='tool'?accent:white;
      mesh(helmet,new T.SphereGeometry(1,36,16,0,TAU,0,PI/2),cap).scale.set(.99,.622,.933);
      oval(helmet,cap,0,0,.111,1.068,.074,1.086);
      oval(helmet,cap,0,.213,.018,.098,.446,.906);
      oval(helmet,green,0,.207,.939,.134,.134,.032);
      if(mode==='build'){
        box(helmet,white,0,.212,.98,.156,.05,.02);
        box(helmet,white,0,.212,.98,.05,.156,.02);
      } else star(helmet,white,0,.21,.981,.079);
    } else if(mode==='paint') {
      const cap=group(pose,-.157,.761,0);
      cap.rotation.z=.237;
      oval(cap,accent,0,.059,0,.977,.285,.892);
      oval(cap,0x98042b,0,.342,0,.067,.099,.076);
      for(const i of [0,1])oval(pose,accent,.689,-.032-i*.05,.72,.143,.02,.032).rotation.y=.48;
    } else if (['lab','plant','xr'].includes(mode)) {
      const visor=group(pose,0,mode==='xr' ? .559 : .117,mode==='xr' ? .805 : .955);
      const xr=mode==='xr';
      const band=mesh(pose,new T.CylinderGeometry(xr ? .966 : 1.11, xr ? 1.02 : 1.132,.164,50,1,true,.52,TAU-1.04),xr ? 0x2f2351 : 0x6b7f87,0,xr ? .485 : .116,0);
      band.scale.z=.858;
      if(xr){
        oval(visor,0x26233f,0,0,0,.78,.239,.195);
        oval(visor,cloth,0,0,.063,.716,.2,.151);
        line(visor,flat(accent),.02,[-.46,.02,.181],[-.11,.022,.222],[.126,.022,.222],[.466,.02,.181]);
      } else {
        for(const s of [-1,1]){
          const lens=ring(visor,0x506678,s*.348,.007,.014,.342,.037);
          lens.scale.y=.861;
          oval(visor,flat(0xfebc40,.19),s*.348,.01,0,.356,.29,.05);
          line(visor,flat(white,.67),.02,[s*.342,.207,.052],[s*.505,.039,.05]);
        }
      }
    } else if(phase===2) {
      oval(pose,cloth,0,.899,.147,.77,.263,.744);
      oval(pose,accent,0,.805,.534,.758,.05,.524);
    } else if(phase===3) {
      cone(pose,cloth,0,.534,0,.86,.968,.151,48).scale.z=.812;
    }

    // Clothing, paws, swishing tail and stage-specific equipment.
    const suit=['suit','estate'].includes(mode), coat=['lab','plant','vet'].includes(mode);
    const nude=['tool','build','books','atom','teach'].includes(mode) && phase !== 2;
    const uniform=coat?white : phase===2 && !suit ? 0x2784c7 : nude ? skin : cloth;
    const tail=group(torso,.44,.49,-.151);
    line(tail,brown,.061,[0,0,0],[.302,-.08,-.17],[.621,-.015,-.23],[.808,.236,-.211]);
    line(tail,skin,.038,[0,0,.036],[.307,-.079,-.118],[.622,-.014,-.178],[.8,.218,-.167]);
    oval(tail,brown,.824,.249,-.2,.115,.191,.089).rotation.z=-.855;
    oval(torso,uniform,0,.856,0,.682,.765,.511);
    if(nude) oval(torso,cream,0,.765,.319,.398,.404,.204);
    for(const s of [-1,1]) {
      const boot=graduate?gold : phase===3?white : suit?0x48312a : skin;
      cone(torso,suit?cloth:skin,s*.293,.325,0,.228,.211,.454);
      oval(torso,boot,s*.325,.177,.055,.288,.145,.366);
      if (phase>=3)oval(torso,graduate?0xce7219 :cloth,s*.325,.101,.066,.29,.049,.35);
      if (phase===3)box(torso,green,s*.325,.218,.402,.213,.04,.031);
      const arm=group(torso,s*.578,1.031,0);
      arm.rotation.z=s*.77;
      oval(arm,coat||suit?uniform:skin,0,-.162,0,.183,.381,.173);
      if(phase>=3)cone(arm,graduate?gold:cloth,0,-.353,0,.183,.161,.091);
      oval(arm,['lab','plant'].includes(mode) ? cloth : skin,0,-.401,.111,.16,.171,.165);
    }
    if(suit || coat || mode==='idea') {
      panel(torso,white,.51,[[-.258,1.253],[.258,1.253],[0,.663]]);
      for(const s of [-1,1]) {
        panel(torso,coat?0xbee4e3:0x556d82,.497,[[s*.207,1.26],[s*.404,1.055],[s*.266,.978],[s*.332,.927],[0,.663]]);
      }
      if(suit)panel(torso,accent,.535,[[0,.657],[-.089,.809],[-.032,1.018],[-.086,1.113],[.086,1.113],[.032,1.018],[.089,.809]]);
      for(const y of [.516,.669])oval(torso,suit?gold:cloth,0,y,.506,.032,.032,.024);
    } else if (phase===2) {
      for (const s of [-1,1]) {
        box(torso,0x65bafa,s*.369,1.013,.42,.14,.361,.079);
        oval(torso,gold,s*.366,.918,.469,.043,.043,.022);
      }
      panel(torso,0x195ba8,.523,[[-.211,.901],[.211,.901],[.167,.706],[0,.652],[-.167,.706]]);
    } else if (mode==='paint') {
      box(torso,0x322032,0,.775,.486,.56,.281,.08);
      for(let i=-1;i<=1;i++)cone(torso,i===0?white:gold,i*.125,.992,.485,.019,.014,.274);
    } else {
      panel(torso,green,.506,[[-.484,1.175],[.484,1.175],[0,.793]]);
      // Raised KU mark on the scarf, built from strokes to work without fonts.
      for(const [a,b,c,d] of [[-.112,.915,-.112,1.014],[-.112,.954,-.04,1.014],[-.09,.964,-.036,.913],[.012,1.013,.012,.935],[.012,.935,.089,.935],[.089,.935,.089,1.013]])
        line(torso,white,.012,[a,b,.54],[c,d,.54]);
    }
    const held=(side, y=.761, z=.383) => {
      const a=group(torso,side*.943,y,z);
      a.scale.setScalar(infant ? .77 : 1);
      return a;
    };
    function paper(p,c,x,y,z,w,h) {
      box(p,c,x,y,z,w,h,.096);
      box(p,white,x,y,z+.049,w*.88,h*.889,.03);
    }
    if (mode==='tool') {
      const tool=held(1,.944);
      tool.rotation.z=-.337;
      const chrome=0x9ab8cd;
      box(tool,chrome,0,0,0,.127,.931,.091);
      box(tool,0x437fa6,0,0,.05,.048,.576,.02);
      ring(tool,chrome,0,-.44,0,.129,.053);
      mesh(tool,new T.TorusGeometry(.188,.068,8,24,PI*1.435),chrome,0,.463,0).rotation.z=.765*PI;
      const driver=held(-1);
      driver.rotation.z=.791;
      cone(driver,0xff7e35,0,-.075,0,.094,.088,.442,8);
      cone(driver,chrome,0,.259,0,.024,.03,.275);
      box(driver,chrome,0,.436,0,.075,.144,.037);
    } else if (mode==='books') {
      for(let i=0;i<3;i++) {
        const p=held(1,.724+i*.127);
        p.rotation.z=.097;
        box(p,[0xea8c55,0x338b83,0xc95d42][i],0,0,0,.522,.139,.298);
        box(p,cream,0,0,.14,.461,.07,.026);
      }
      const p=held(-1,.79);
      for(const s of [-1,1]) {
        const page=group(p,s*.165,.017,0);
        page.rotation.z=s*.302;
        paper(page,green,0,0,0,.336,.37);
        for(const y of [-.064,.024,.093])box(page,0xd0b78a,0,y,.076,.211,.018,.016);
      }
    } else if (mode==='atom') {
      const p=held(-1,1.01);
      for(let i=0;i<3;i++){
        const orbit=group(p);
        orbit.rotation.z=i*PI/3;
        orbit.rotation.x=.17*i;
        ring(orbit,cloth,0,0,0,.423,.015).scale.y=.417;
        oval(orbit,accent,.423,0,0,.048,.048,.048);
      }
      oval(p,gold,0,0,0,.111,.111,.111);
      const s=held(1);s.rotation.z=-.4;
      box(s,accent,0,.104,0,.218,.82,.06);
      for(let i=0;i<8;i++) box(s,cloth,-.059,-.217+i*.09,.032,.095,.017,.02);
    } else if(mode==='build') {
      const tube=held(1,.677);
      tube.rotation.z=-.4;
      cone(tube,0xefedf0,0,0,0,.108,.108,.891);
      cone(tube,0xa2b2cb,0,.45,0,.075,.075,.018);
      cone(tube,cloth,0,0,0,.113,.113,.122);
      const plan=held(-1,.846);
      plan.rotation.z=.209;
      paper(plan,0x4986be,0,0,0,.47,.641);
      box(plan,cloth,0,.282,.06,.192,.094,.021);
      line(plan,0x4986be,.012,[-.126,-.19,.082],[-.119,.102,.082],[.118,.102,.082],[.118,-.19,.082],[-.126,-.19,.082]);
    } else if (mode==='idea') {
      const bulb=held(-1,.899);
      oval(bulb,0xffcc47,0,.183,0,.218,.253,.195);
      line(bulb,white,.018,[-.088,.228,.182],[0,.146,.204],[.099,.228,.18]);
      for (const y of [-.061,-.121,-.181])cone(bulb,0x696768,0,y,0,.092,.097,.047);
      const chart=held(1,.811);
      paper(chart,cloth,0,0,0,.588,.493);
      for(let i=0;i<3;i++)box(chart,[0x62c5ae,0x3f6ea7,0xe48244][i],-.151+i*.15,-.139+i*.053,.091,.095,.104+i*.106,.039);
    } else if (mode==='suit') {
      const bag=held(1,.544);
      ring(bag,brown,0,.234,0,.11,.034);
      box(bag,0x713f22,0,-.023,0,.588,.439,.178);
      box(bag,0xab6035,0,.109,.065,.596,.181,.117);
      box(bag,gold,0,.011,.135,.083,.087,.026);
    } else if (mode==='estate') {
      const house=held(1,.85);
      box(house,cream,0,-.075,0,.51,.386,.372);
      panel(house,0xd05944,-.21,[[-.352,.096],[0,.362],[.352,.096]],.421);
      box(house,cloth,-.07,-.148,.188,.107,.228,.036);
      box(house,0x72d3f3,.124,-.049,.188,.107,.107,.026);
      const key=held(-1,.741);
      key.rotation.z=.487;
      ring(key,gold,0,.231,0,.136,.051);
      box(key,gold,0,-.098,0,.075,.434,.067);
      for (const y of [-.199,-.295])box(key,gold,.05,y,0,.157,.057,.061);
    } else if(mode==='lab') {
      for(const s of [-1,1]){
        const b=held(s,.791);
        cone(b,0xa3d6e5,0,.128,0,.081,.08,.434);
        cone(b,white,0,.337,0,.111,.111,.072);
        if(s===-1) {
          cone(b,0xe6ecfe,0,0,0,.079,.308,.439);
          cone(b,0x5c69a7,0,-.102,0,.183,.314,.251);
        } else {
          oval(b,0xe6ecfe,0,-.04,0,.247,.247,.22);
          oval(b,accent,0,-.102,.042,.234,.202,.199);
        }
      }
    } else if(mode==='plant') {
      const pot=group(torso,0,.636,.71);
      cone(pot,0xbc634c,0,0,0,.347,.266,.399);
      cone(pot,0xe48862,0,.213,0,.387,.387,.092);
      cone(pot,brown,0,.26,0,.332,.332,.016);
      cone(pot,green,0,.419,0,.016,.02,.362);
      for(const s of [-1,1])oval(pot,s<0?accent:0x60aa2a,s*.151,s<0 ? .525 : .472,.03,.194,.086,.078).rotation.z=s*.644;
    } else if(mode==='vet'){
      line(torso,0x2f4f69,.027,[-.422,1.196,.478],[-.336,.785,.547],[0,.632,.556],[.325,.786,.546],[.417,1.19,.479]);
      line(torso,cloth,.032,[0,.63,.571],[.024,.526,.547],[.228,.497,.498]);
      oval(torso,cloth,.247,.508,.53,.114,.114,.068);
      oval(torso,white,.247,.508,.585,.074,.074,.043);
      const pup=held(-1,.853);
      oval(pup,white,0,-.183,0,.179,.238,.144);
      oval(pup,white,0,.074,0,.245,.215,.254);
      for(const s of [-1,1]){
        oval(pup,brown,s*.078,.072,.238,.021,.037,.023);
        oval(pup,0x6a3719,s*.214,.045,.034,.081,.18,.118).rotation.z=s*.338;
      }
      oval(pup,brown,0,.015,.254,.056,.03,.022);
      oval(pup,0xf89983,0,-.036,.244,.027,.037,.023);
    } else if(mode==='paint'){
      const pallet=held(-1,.722);
      oval(pallet,0xc58f54,0,0,0,.343,.26,.062);
      [accent,0xffb12d,white,0x2d8759,0x354bb4].forEach((c,i)=>{
        const a=(i-2)*.83;
        oval(pallet,c,-.251*Math.cos(a),.17*Math.sin(a),.051,.053,.05,.031);
      });
      const brush=held(1,.79);
      brush.rotation.z=-.564;
      cone(brush,0xc27c37,0,0,0,.043,.025,.703);
      cone(brush,0xa0b7ce,0,.291,0,.096,.061,.151);
      oval(brush,accent,0,.444,0,.091,.154,.08);
    } else if (mode==='teach'){
      const board=held(1,.757);
      box(board,0xb3774c,0,0,0,.708,.538,.113);
      box(board,green,0,0,.069,.636,.457,.031);
      line(board,white,.013,[-.214,0,.093],[-.108,-.087,.093],[.157,.118,.093]);
      const chalk=held(-1,.927);
      chalk.rotation.z=.621;
      cone(chalk,white,0,0,0,.047,.047,.38);
    } else if(mode==='xr'){
      for (const s of [-1,1]){
        const control=held(s,.832);
        control.rotation.z=-s*.356;
        cone(control,white,0,0,0,.084,.051,.401);
        ring(control,cloth,0,.207,0,.186,.033);
        oval(control,accent,0,.161,.062,.045,.045,.047);
      }
    }
    // Official illustration on the back of the cape or rucksack, also visible after turning.
    let active=true;
    const patch=group(torso,0,.837,-.543);
    patch.rotation.y=PI;
    if(mature) {
      panel(torso,graduate?0x9c3045:0x006243,-.606,[[-.485,1.36],[-.897,.292],[0,.182],[.897,.292],[.485,1.36]],.071);
      line(torso,gold,.023,[-.895,.299,-.609],[0,.187,-.609],[.895,.299,-.609]);
      patch.position.z=-.628;
      const brooch=group(torso,-.419,.986,.461);
      oval(brooch,gold,0,0,0,.118,.118,.061);
      star(brooch,white,0,0,.055,.073);
    } else {
      box(patch,cloth,0,0,-.113,.763,.683,.315);
      box(patch,accent,0,.207,.045,.759,.083,.041);
    }
    oval(patch,cream,0,0,.022,.291,.291,.063);
    const source=image(college);
    if(source){
      const tex=keep(new T.TextureLoader().load(source, t=>{
        if(!active){t.dispose();return;}
        const ratio=t.image.width/t.image.height;
        decal.scale.set(Math.min(1,ratio),Math.min(1,1/ratio),1);
        redraw();
      }));
      tex.colorSpace=T.SRGBColorSpace;
      const ink=keep(new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));
      const decal=mesh(patch,new T.PlaneGeometry(.444,.444),ink,0,0,.093);
    }
    if (graduate) {
      const crown=group(pose,0,['build','tool'].includes(mode)?1.265:mode==='paint'?1.17:1.029,0);
      cone(crown,gold,0,0,0,.345,.316,.177);
      cone(crown,0xffdf57,0,-.081,0,.33,.33,.05);
      for(let i=0;i<7;i++){
        const spire=group(crown);
        spire.rotation.y=i*TAU/7;
        cone(spire,gold,0,.17,.31,0,.155,.256,4);
        oval(spire,0xffe36a,0,.269,.31,.04,.04,.04);
        oval(spire,i%2?0xb12842:0x006042,0,.022,.347,.039,.049,.021);
      }
    }
    if(phase>=3) {
      const sparkle=flat(mature ? 0xffbd35 : 0x40bd95);
      for(let i=0;i<(graduate?10:mature?6:3);i++){
        const a=i*2.4;
        const r=1.485+.097*Math.sin(i*3.03);
        const glint=star(halo,sparkle,Math.cos(a)*r,.574+(i*7%13)*.195,Math.sin(a)*r,.055+.016*(i%3));
        glint.userData.theta=a;
      }
    }
    if(mature){
      const aura=ring(root,flat(graduate?0xffcb57:0x6addae,.72),0,1.744,-.968,1.573,.026);
      if(graduate)ring(root,flat(0xffe07f,.51),0,1.744,-.969,1.677,.017);
      aura.rotation.x=-.14;
    }
    return {root,body,eyes,tail,halo,dispose:()=>{
      active=false;
      for(const item of resources)item.dispose();
    }};
  }


  function mount(el) {
    const T=window.THREE;
    const surface=document.createElement('div');
    surface.style.cssText='width:100%;height:100%;position:relative;overflow:hidden;display:grid;place-items:center;isolation:isolate';
    el.replaceChildren(surface);
    const canvas=document.createElement('canvas');
    canvas.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab;user-select:none;-webkit-tap-highlight-color:transparent';
    const quiet=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let renderer, scene, camera;
    const state={surface,update,destroy};
    let model, viewKey='', col, phase, lastActual, lastLevel, previousPreview=false;
    let shown=true, disposed=false, frameID=0, lastDraw=0, hover=false, pointer=null;
    let width=0,height=0,angle=-.12,tilt=0,target=angle,enter=0,jump=-5000,evolution=false;
    let observer, sizeObserver;
    try {
      if(!T)throw new Error('Three not loaded');
      const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
        ||canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
      if(!context)throw new Error('WebGL unavailable');
      renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
      renderer.setClearColor(0x000000,0);
      scene=new T.Scene();
      camera=new T.OrthographicCamera(-3,3,4,-.2,.1,49);
      camera.position.set(0,3.66,11);
      camera.lookAt(0,1.776,0);
      scene.add(new T.HemisphereLight(0xfffbf6,0xfeebd7,1.86));
      const key=new T.DirectionalLight(0xfff9ef,1.92);
      key.position.set(-3,6,5);
      scene.add(key);
      const rim=new T.DirectionalLight(0xbfeaff,2.27);
      rim.position.set(2,2,-4);
      scene.add(rim);
      surface.append(canvas);
      canvas.setAttribute('role','button');
      canvas.tabIndex=0;
      canvas.title='좌우로 돌리기 · 눌러서 인사하기';
      canvas.addEventListener('pointerdown',e=>{
        if(e.button!==0 || pointer)return;
        pointer={id:e.pointerId,x:e.clientX,start:target,moved:false};
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor='grabbing';
      });
      canvas.addEventListener('pointermove',e=>{
        if(!pointer||e.pointerId!==pointer.id)return;
        const d=e.clientX-pointer.x;
        if(Math.abs(d)>4)pointer.moved=true;
        target=pointer.start+d*TAU/Math.max(199,width);
        schedule();
      });
      const release=e=>{
        if(pointer?.id!==e.pointerId)return;
        if(!pointer.moved&&e.type==='pointerup')greet();
        pointer=null;
        canvas.style.cursor='grab';
      };
      for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,release);
      canvas.addEventListener('pointerenter',()=>{hover=true;schedule();});
      canvas.addEventListener('pointerleave',()=>{hover=false;schedule();});
      canvas.addEventListener('keydown',e=>{
        if(e.key==='ArrowRight') target+=PI/5;
        else if(e.key==='ArrowLeft') target-=PI/5;
        else if(e.key==='Home') target=-.12;
        else if (e.key==='Enter'||e.key===' ')greet();
        else return;
        e.preventDefault();schedule();
      });
      canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
      if(window.IntersectionObserver) {
        observer=new IntersectionObserver(([record])=>{
          shown=record.isIntersecting;
          if(shown) schedule();
        });
        observer.observe(surface);
      }
      if(window.ResizeObserver){
        sizeObserver=new ResizeObserver(schedule);
        sizeObserver.observe(surface);
      } else window.addEventListener('resize',schedule);
      document.addEventListener('visibilitychange',schedule);
    } catch {
      renderer?.dispose();
      renderer=null;
    }
    function greet(){
      jump=performance.now();
      schedule();
    }
    function fallback(){
      stop();
      renderer=null;
      surface.replaceChildren();
      surface.dataset.renderer='illustration';
      const plate=document.createElement('img');
      plate.src=image(col);
      plate.style.cssText='position:absolute;top:50%;left:50%;object-fit:contain;transform:translate(-50%,-50%);width:auto;max-width:81%;aspect-ratio:auto';
      plate.style.height=(59+phase*5)+'%';
      plate.alt=theme(col)+' · '+phase+'단계 · 일러스트';
      const medal=document.createElement('img');
      medal.src=growth(phase);
      medal.alt='성장기 '+phase+'단계';
      medal.style.cssText='position:absolute;width:20%;height:27%;right:6%;bottom:7%;object-fit:contain;background:#fffffff2;padding:5px;border-radius:50%;box-sizing:border-box;border:2px solid #f2c967';
      surface.append(plate,medal);
      function hop(){
        if(!quiet?.matches)plate.animate?.([{translate:'0 0'},{translate:'0 -8px',rotate:'-4deg'},{translate:'0 0'}],{duration:420});
      }
      plate.onclick=hop;
      hop();
    }
    function stop(){
      cancelAnimationFrame(frameID);
      frameID=0;
      observer?.disconnect();sizeObserver?.disconnect();
      window.removeEventListener('resize',schedule);
      document.removeEventListener('visibilitychange',schedule);
      if(model){scene.remove(model.root);model.dispose();model=null;}
      renderer?.dispose();
    }
    function destroy(){disposed=true;stop();surface.remove();views.delete(el);}
    function resize(){
      const w=surface.clientWidth,h=surface.clientHeight;
      if(!w||!h)return false;
      if(w!==width||h!==height){
        width=w;height=h;
        const aspect=w/h;
        const extent=Math.max(4.55,3.84/aspect);
        camera.top=extent/2;camera.bottom=-camera.top;
        camera.right=aspect*camera.top;camera.left=-camera.right;
        camera.updateProjectionMatrix();
        renderer.setSize(w,h,false);
      }
      return true;
    }
    function schedule(){
      if(renderer&&!frameID&&shown&&!document.hidden&&!disposed)frameID=requestAnimationFrame(draw);
    }
    function draw(now){
      frameID=0;
      if(!renderer||!model||!shown||document.hidden||disposed)return;
      if(!surface.isConnected || surface.parentElement!==el){destroy();return;}
      if(now-lastDraw<30 && !pointer){schedule();return;}
      if(!resize())return;
      lastDraw=now;
      const still=quiet?.matches;
      const t=still?0:now*.001;
      const age=(now-enter)*.001;
      const landing=still?1:Math.min(1,Math.max(0,age/(evolution ? .93 : .43)));
      angle+=(target-angle)*(still?1:pointer ? .72 : .32);
      tilt+=((hover ? 1 : 0)-tilt)*.26;
      const hi=still?0:Math.max(0,1-(now-jump)/490);
      const wave=Math.sin(PI*hi), pop=Math.sin(PI*landing);
      const {body,tail,eyes,halo}=model;
      body.rotation.y=angle+.048*Math.sin(t*.98)+ (evolution?TAU*(1-landing)**2:0);
      body.rotation.z=still?0:.017*Math.sin(2*t)+tilt*.039-.085*wave;
      const size=1+(still?0:tilt*.012)-.115*(1-landing)+.043*pop;
      body.scale.setScalar(size);
      body.position.y=.116*wave+pop*(evolution ? .132 : .063);
      tail.rotation.x=Math.sin(t*3.07)*.186;
      tail.rotation.z=Math.sin(t*2.59)*.135;
      for(const eye of eyes)eye.scale.y=still?1:1-.915*Math.max(0,1-Math.abs((t%4.68)-2.48)*9);
      halo.rotation.y=t*.469+landing*1.6;
      for (const glint of halo.children) {
        glint.rotation.y=-halo.rotation.y;
        // Keep the eyes and the identifying props clear of foreground sparkles.
        glint.visible=Math.abs(Math.cos(glint.userData.theta - halo.rotation.y))>.774;
      }
      halo.position.y=.088*Math.sin(t*2.65);
      halo.scale.setScalar(1+.075*Math.sin(t*2.13)+.24*pop);
      renderer.render(scene,camera);
      if(!still)schedule();
    }
    function update(college,level,preview) {
      const actual=stage(level);
      const next=preview||actual;
      const key=college+'/'+next;
      evolution=!preview && col===college && lastActual!=null && actual>lastActual;
      const levelUp=!preview && !previousPreview && col===college && level>lastLevel;
      previousPreview=!!preview;
      lastLevel=level;
      lastActual=actual;
      if(viewKey===key) {
        if(levelUp)greet();
        schedule();
        return;
      }
      if(col!==college)target=angle=-.12;
      viewKey=key; col=college; phase=next;
      surface.dataset.stage=String(phase);
      if(!renderer)return fallback();
      surface.dataset.renderer='three';
      canvas.setAttribute('aria-label',theme(col)+' · '+phase+'단계. 좌우 방향키로 회전하고 Enter로 인사해요.');
      if(model){scene.remove(model.root);model.dispose();model=null;}
      try {
        model=build(T,col,phase,schedule);
        scene.add(model.root);
        enter=performance.now();
        schedule();
      } catch (e) {
        console.warn('쿠 일러스트로 전환합니다.',e.message);
        fallback();
      }
    }
    return state;
  }
  function render(el,college,level,previewStage=0) {
    if(!el)return;
    let view=views.get(el);
    if(view?.surface.parentElement!==el) {
      view?.destroy();
      view=mount(el);
      views.set(el,view);
    }
    const preview=Number(previewStage);
    view.update(college,Number(level)||1,Number.isInteger(preview)&&preview>=1&&preview<=5 ? preview : 0);
  }
  window.KUAvatar=Object.freeze({render,image,growth,stageThumb,theme,stage,destroy:el=>views.get(el)?.destroy()});
})();
