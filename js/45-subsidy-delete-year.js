/* ============================================================
 * 보조사업 연도별 삭제·미분류 정리 (v70)
 * (원본 app.js 11238~11334행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v70-subsidy-delete-year-uncat-clean-20260716 ===== */
(() => {
  const API_BASE=window.NAEPO.config.apiBase, TOKEN_KEY="npo_session_token";
  const PROJECT_KEY="naepo_subsidy_active_project_v63", YEAR_KEY="naepo_subsidy_active_year_v65";
  const REG_KEY="naepo_subsidy_project_list_by_year_v70", DEFAULT="여성농업", UNCAT="__uncategorized_parts__";
  const $=id=>document.getElementById(id);
  const token=()=>{try{return sessionStorage.getItem(TOKEN_KEY)||""}catch(_){return""}};
  const safe=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const money=v=>(Number(v)||0).toLocaleString("ko-KR");
  const arr=p=>Array.isArray(p)?p:(p&&Array.isArray(p.items)?p.items:[]);
  const nowYear=()=>String(new Date().getFullYear());
  const y=v=>String(v||nowYear()).replace(/[^\d]/g,"").slice(0,4)||nowYear();
  const pname=v=>{const s=String(v||DEFAULT).trim()||DEFAULT;return /여성\s*농업|여성농업인|편의장비/.test(s)?DEFAULT:s};
  async function api(path,opt={}){
    const h=Object.assign({"Content-Type":"application/json"},opt.headers||{}), t=token();
    if(t) h.Authorization="Bearer "+t;
    const r=await window.NAEPO.http(API_BASE+path,Object.assign({},opt,{headers:h}));
    const d=await r.json().catch(()=>null);
    if(!r.ok) throw new Error((d&&d.error)||`서버 오류 (${r.status})`);
    return d;
  }
  function reg(){try{const o=JSON.parse(localStorage.getItem(REG_KEY)||"{}");return o&&typeof o==="object"&&!Array.isArray(o)?o:{}}catch(_){return{}}}
  function saveReg(o){try{localStorage.setItem(REG_KEY,JSON.stringify(o||{}))}catch(_){}}
  function removedKey(year){return `naepo_subsidy_removed_projects_${y(year)}_v71`}
  function removedSet(year){try{return new Set(JSON.parse(localStorage.getItem(removedKey(year))||"[]").map(pname))}catch(_){return new Set()}}
  function saveRemoved(year,set){try{localStorage.setItem(removedKey(year),JSON.stringify([...set]))}catch(_){}}
  function setList(year,names){const yy=y(year), o=reg(), removed=removedSet(yy);const existing=Array.isArray(o[yy])?o[yy]:[];o[yy]=[...new Set([DEFAULT].concat(existing.map(pname).filter(Boolean)).concat((names||[]).map(pname).filter(Boolean)))].filter(n=>n===DEFAULT||!removed.has(pname(n)));saveReg(o);return o[yy]}
  function removeName(year,name){const yy=y(year), o=reg(), n=pname(name);const rm=removedSet(yy);rm.add(n);saveRemoved(yy,rm);const list=Array.isArray(o[yy])?o[yy]:[DEFAULT];o[yy]=[DEFAULT].concat(list.filter(x=>pname(x)!==DEFAULT&&pname(x)!==n));saveReg(o)}
  function clearOldOnce(){const flag="naepo_subsidy_v70_old_keys_cleared";if(localStorage.getItem(flag)==="1")return;["naepo_subsidy_project_list_v63","naepo_subsidy_project_list_by_year_v68","naepo_subsidy_project_list_by_year_v69"].forEach(k=>localStorage.removeItem(k));localStorage.setItem(flag,"1")}
  function rowYear(r){return y(r.projectYear||r.year||nowYear())}
  function rowProj(r){return pname(r.projectName||r.projectDisplayName||r.businessName||r.subsidyName||DEFAULT)}
  async function rebuild(year){
    const yy=y(year);
    localStorage.setItem(YEAR_KEY,yy);
    if(window.NaepoSubsidyV53&&window.NaepoSubsidyV53.load){
      await window.NaepoSubsidyV53.load();
      return;
    }
    try{
      const [rows,registry]=await Promise.all([api("/api/subsidy-projects"),api("/api/subsidy-project-registry").catch(()=>[])]);
      setList(yy,arr(rows).filter(r=>rowYear(r)===yy).map(rowProj).concat(arr(registry).filter(r=>y(r.projectYear||r.year)===yy).map(r=>pname(r.projectName))));
    }catch(_){setList(yy,[DEFAULT])}
  }
  async function deleteProject(){
    const yy=y($("subsidy-project-year-v65")?.value||localStorage.getItem(YEAR_KEY));
    const proj=pname(document.querySelector(".subsidy-project-btn.on")?.getAttribute("data-subsidy-project")||localStorage.getItem(PROJECT_KEY));
    if(!confirm(`${yy}년 ${proj} 사업을 삭제할까요?\n해당 연도/사업의 명단과 버튼만 삭제됩니다.`))return;
    const password=prompt("삭제하려면 로그인 비밀번호를 입력해주세요.");
    if(!password)return;
    const res=await api("/api/subsidy-projects/delete-project",{method:"POST",body:JSON.stringify({projectName:proj,projectYear:yy,password})});
    removeName(yy,proj); localStorage.setItem(PROJECT_KEY,DEFAULT); localStorage.setItem(YEAR_KEY,yy);
    alert(`${yy}년 ${proj} 사업 삭제 완료\n삭제된 명단: ${res.deleted||0}명\n사업목록 삭제: ${res.registryDeleted||0}건`);
    await rebuild(yy);
  }
  function ensureUncat(){
    const sel=$("group-apply-select"); if(!sel)return;
    if(![...sel.options].some(o=>o.value===UNCAT)){const opt=document.createElement("option");opt.value=UNCAT;opt.textContent="미분류";sel.appendChild(opt)}
  }
  async function ungrouped(){
    const [pp,gg]=await Promise.all([api("/api/parts"),api("/api/groups")]);
    const parts=arr(pp), groups=arr(gg), used=new Set();
    groups.forEach(g=>(g.partIds||[]).forEach(id=>used.add(String(id))));
    return parts.filter(p=>!used.has(String(p.id)));
  }
  function addPart(p){
    const b=$("btn-add-item-row"); if(!b)return alert("품목 추가 버튼을 찾지 못했습니다.");
    b.click(); const rows=document.querySelectorAll("#items-builder-root .item-row-card"), row=rows[rows.length-1]; if(!row)return;
    row.dataset.partId=p.id||"";
    const set=(s,v)=>{const el=row.querySelector(s); if(!el)return; el.value=v??""; el.dispatchEvent(new Event("input",{bubbles:true})); el.dispatchEvent(new Event("change",{bubbles:true}))};
    set(".p-item",p.name||""); set(".p-spec",p.spec||""); set(".p-qty","1"); set(".p-price",Number(p.unitPrice||0)); set(".p-amount",Number(p.unitPrice||0)); set(".p-tax","0");
  }
  async function openUncat(){
    const parts=await ungrouped(); if(!parts.length)return alert("미분류 품목이 없습니다.");
    document.querySelectorAll(".v70-uncat").forEach(e=>e.remove());
    const ov=document.createElement("div"); ov.className="v70-uncat";
    ov.innerHTML=`<div class="v70-uncat-box"><div class="v70-head"><h3>미분류 품목 선택</h3><button class="v70-x">×</button></div><input class="v70-search" placeholder="품목명 / 규격 / 위치 검색"><div class="v70-list">${parts.map(p=>`<label class="v70-item" data-key="${safe(`${p.name||""} ${p.spec||""} ${p.storageLocation||""}`.toLowerCase())}"><input type="checkbox" data-pid="${safe(p.id)}"><span><b>${safe(p.name||"")}</b><small>${safe(p.spec||"-")} · ${safe(p.storageLocation||"-")}</small></span><em>재고 ${money(p.stock)} · ${money(p.unitPrice)}원</em></label>`).join("")}</div><div class="v70-foot"><button class="btn btn-o btn-sm v70-cancel">취소</button><button class="btn btn-p btn-sm v70-add">선택 품목 추가</button></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click",ev=>{if(ev.target.closest(".v70-x,.v70-cancel"))ov.remove(); if(ev.target.closest(".v70-add")){const ids=[...ov.querySelectorAll("input[type=checkbox]:checked")].map(c=>c.dataset.pid); if(!ids.length)return alert("추가할 품목을 선택해주세요."); ids.forEach(id=>{const p=parts.find(x=>String(x.id)===String(id)); if(p)addPart(p)}); const sel=$("group-apply-select"); if(sel)sel.value=""; ov.remove();}});
    ov.querySelector(".v70-search").addEventListener("input",ev=>{const q=ev.target.value.trim().toLowerCase();ov.querySelectorAll(".v70-item").forEach(i=>i.style.display=!q||String(i.dataset.key).includes(q)?"":"none")});
  }
  function interceptUncat(ev){
    const sel=ev.target.closest?.("#group-apply-select"), btn=ev.target.closest?.("#btn-apply-group"), gs=$("group-apply-select");
    if((sel&&sel.value===UNCAT)||(btn&&gs&&gs.value===UNCAT)){
      ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
      window.__v36GroupOpening=false; window.__v37GroupOpening=false;
      openUncat().catch(e=>alert(e.message||"미분류 품목 불러오기 실패"));
      setTimeout(()=>{const s=$("group-apply-select"); if(s){s.value=""; ensureUncat()}},100);
      return true;
    }
    return false;
  }
  ["change","input","click"].forEach(type=>window.addEventListener(type,ev=>{
    if(type==="change"){const ys=ev.target.closest?.("#subsidy-project-year-v65"); if(ys){ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();rebuild(ys.value);return;}}
    if(type==="click"){const del=ev.target.closest?.("#subsidy-project-delete-v65"); if(del){ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();deleteProject().catch(e=>alert(e.message||"사업 삭제 실패"));return;}}
    interceptUncat(ev);
  },true));
  document.addEventListener("DOMContentLoaded",()=>{clearOldOnce(); ensureUncat(); rebuild(localStorage.getItem(YEAR_KEY)||nowYear()).catch(()=>{}); setInterval(ensureUncat,1200)});
})();
