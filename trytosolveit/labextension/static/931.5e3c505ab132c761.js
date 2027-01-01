"use strict";(self.rspackChunktrytosolveit=self.rspackChunktrytosolveit||[]).push([[931],{238(e,t,o){o.r(t),o.d(t,{default:()=>W});var n=o(331),l=o(879),r=o(205),i=o(832),a=o(85),s=o(660),d=o(72),c=o.n(d),p=o(825),u=o.n(p),m=o(659),f=o.n(m),h=o(56),y=o.n(h),v=o(540),g=o.n(v),b=o(113),k=o.n(b),C=o(646),x={};x.styleTagTransform=k(),x.setAttributes=y(),x.insert=f().bind(null,"head"),x.domAPI=u(),x.insertStyleElement=g(),c()(C.A,x),C.A&&C.A.locals&&C.A.locals;let w="jp-ai-prompt-busy",A="jp-ai-prompt-queued",_=new WeakSet;function j(e){return i.URLExt.join(a.ServerConnection.makeSettings().baseUrl,"trytosolveit",e)}let S=0;class I extends s.Widget{constructor(e){super(),this._baseUrl=document.createElement("input"),this._model=document.createElement("input"),this._effort=document.createElement("select"),this._key=document.createElement("input"),this._models=document.createElement("datalist"),this._note=document.createElement("div"),this.addClass("trytosolveit-form");let t=document.createElement("div");t.className="trytosolveit-form-grid",this.node.appendChild(t);let o=(e,o,n)=>{let l=document.createElement("label");l.className="trytosolveit-form-label",l.textContent=e,t.appendChild(l);let r=document.createElement("div");if(r.className="trytosolveit-form-control",r.appendChild(o),n){let e=document.createElement("div");e.className="trytosolveit-form-hint",e.textContent=n,r.appendChild(e)}t.appendChild(r)};for(let[t,o]of(this._baseUrl.type="url",this._baseUrl.value=e.base_url,this._baseUrl.placeholder="https://api.openai.com/v1",this._baseUrl.spellcheck=!1,this._model.type="text",this._model.value=e.model,this._model.placeholder="model name",this._model.spellcheck=!1,this._models.id=`trytosolveit-models-${++S}`,this._model.setAttribute("list",this._models.id),[["","Default"],["none","None"],["minimal","Minimal"],["low","Low"],["medium","Medium"],["high","High"],["xhigh","Extra high"],["max","Max"]])){let e=document.createElement("option");e.value=t,e.textContent=o,this._effort.appendChild(e)}this._effort.value=e.reasoning_effort||"";let n=document.createElement("div");n.className="trytosolveit-form-row",n.appendChild(this._model),n.appendChild(this._models);let l=document.createElement("button");l.type="button",l.className="jp-mod-styled",l.textContent="Load list",l.title="Ask the provider which models this key can use",l.addEventListener("click",()=>{this._loadModels(l)}),n.appendChild(l),this._key.type="password",this._key.autocomplete="off",this._key.spellcheck=!1,this._key.value="",this._key.placeholder=e.api_key_set?"••••••••  saved — leave blank to keep it":"paste your API key",o("Base URL",this._baseUrl,"The provider API root, ending at /v1."),o("Model",n,"Name the model this key may call."),o("Thinking",this._effort,"Reasoning effort. Default uses whatever the provider picks."),o("API key",this._key,"Stored on this Jupyter server, never in the notebook or in git."),this._note.className="trytosolveit-form-note",this.node.appendChild(this._note),this._say(`Saved in ${e.config_path} (mode 600).`)}value(){let e={model:this._model.value.trim(),reasoning_effort:this._effort.value},t=this._baseUrl.value.trim();t&&(e.base_url=t);let o=this._key.value.trim();return o&&(e.api_key=o),e}_say(e,t=!1){this._note.textContent=e,this._note.classList.toggle("jp-mod-error",t)}async _loadModels(e){e.disabled=!0,this._say("Loading models…");try{let e=await a.ServerConnection.makeRequest(j("models"),{method:"POST",body:JSON.stringify(this.value())},a.ServerConnection.makeSettings()),t=await e.json().catch(()=>({}));if(!e.ok)throw Error(t.message||e.statusText);let o=Array.isArray(t.models)?t.models:[];this._models.innerHTML="",o.forEach(e=>{let t=document.createElement("option");t.value=e,this._models.appendChild(t)}),this._say(o.length?`${o.length} models found — start typing in Model.`:"The provider listed no models for this key.")}catch(e){this._say(e instanceof Error?e.message:String(e),!0)}finally{e.disabled=!1}}}let E=null;async function T(){try{return await async function(){if(E)return E;E=(async()=>{let e=new I(await async function(){let e=await a.ServerConnection.makeRequest(j("config"),{},a.ServerConnection.makeSettings());if(!e.ok)throw Error(`could not read the TryToSolveIt settings (${e.status})`);return await e.json()}()),t=new n.Dialog({title:"TryToSolveIt settings",body:e,buttons:[n.Dialog.cancelButton(),n.Dialog.okButton({label:"Save"})]});if(!(await t.launch()).button.accept)return!1;let o=await a.ServerConnection.makeRequest(j("config"),{method:"POST",body:JSON.stringify(e.value())},a.ServerConnection.makeSettings());if(!o.ok)throw Error((await o.json().catch(()=>({}))).message||o.statusText);return!0})();try{return await E}finally{E=null}}()}catch(e){return(0,n.showErrorMessage)("TryToSolveIt",e instanceof Error?e.message:String(e)),!1}}let N=new Map,M=Promise.resolve(),P=0;function L(e){let t=e.model.sharedModel.getMetadata("ai");return t&&"object"==typeof t&&!Array.isArray(t)?t:{}}function $(e,t){e.model.sharedModel.setMetadata("ai",t)}function O(e,t){$(e,{...L(e),...t})}function D(e,t,o,n){let l=e.model,r={...o?{model:o}:{},...(null==n?void 0:n.length)?{tools:n}:{}};l.sharedModel.setOutputs([{output_type:"display_data",data:{"text/markdown":t,"text/plain":t},metadata:Object.keys(r).length?{ai:r}:{}}])}let B="<summary>Thinking and tool calls</summary>";function R(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function U(e){return e.model.sharedModel.getOutputs().filter(e=>"display_data"===e.output_type||"execute_result"===e.output_type).map(e=>{var t;let o=(null!=(t=e.data)?t:{})["text/markdown"];return function(e){let t,o=e.replace(/^\s+/,"");if(!o.startsWith("<details"))return e;let n=o.indexOf(B);if(n<0||n>120)return e;let l=/<\/?details\b[^>]*>/gi,r=0;for(;null!==(t=l.exec(o));)if(0===(r+=t[0].startsWith("</")?-1:1))return o.slice(l.lastIndex).replace(/^\s+/,"");return e}("string"==typeof o?o:Array.isArray(o)?o.join(""):"")}).join("\n")}function z(e){let t,o=[],n=/```([^\n]*)\n([\s\S]*?)```/g;for(;null!==(t=n.exec(e));){let e=t[1].trim().split(/\s+/)[0].toLowerCase();if(!/^(py|python|ipython)(\d+(\.\d+)?)?$/.test(e))continue;let n=t[2].replace(/\s+$/,"");n.trim()&&o.push(n)}return o}function q(e){return"prompt"===L(e).type&&""!==e.model.sharedModel.getSource().trim()}function J(e,t,o,n,r,s=!1){return async(d,...c)=>{let p=r?r(d):d.selectedCells.length?d.selectedCells:d.activeCell?[d.activeCell]:[];if(s){let e=p.filter(e=>"prompt"!==L(e).type),t=d.activeCellIndex,l=e.length?o(d,e,...c):Promise.resolve(!0);return n(d,t),l}if(!p.some(q))return p.length>0&&p.every(e=>"prompt"===L(e).type&&!q(e))?(n(d,d.activeCellIndex),!0):t(d,...c);let u=d.activeCellIndex,m=async function(e,t,o,n,r){let s=t.model?function(e,t){for(let o of e.shell.widgets("main"))if(o instanceof l.NotebookPanel&&o.content.model===t)return o;return null}(e,t.model):null;for(let e of o)if(q(e))s&&await async function e(t,o,n=!0){var l,r,s,d,c,p;let u=t.context.model;if(!u||""===o.model.sharedModel.getSource().trim())return;let m=o.model.id;o.outputHidden=!1,null==(l=N.get(m))||l.abort();let f=new AbortController;N.set(m,f);let h=P>0;P+=1;let y=M,v=()=>void 0;M=new Promise(e=>{v=e});let g=o.model;if(h){o.node.classList.add(A);try{D(o,"_Queued…_")}catch(e){}}let b=null==(r=t.sessionContext.session)?void 0:r.kernel,k=null,C=!1,x=()=>void 0,_="",j="Thinking…",S="",I=[],E=[],L=!0,$=new Set,O=e=>{let t=null==e?void 0:e.className;if("string"!=typeof t)return null;let o=/(?:^|\s)trytosolveit-trace-(\d+)(?:\s|$)/.exec(t);return o?Number(o[1]):null},U=e=>{let t=e.target,o=O(t);null!==o&&(t.open?$.add(o):$.delete(o))},z=e=>{var t,o;let n=e.target,l=null==(o=null==(t=null==n?void 0:n.closest)?void 0:t.call(n,"summary"))?void 0:o.parentElement;if(!l||"DETAILS"!==l.tagName)return;let r=O(l);null!==r&&(l.open?$.delete(r):$.add(r))};o.node.addEventListener("toggle",U,!0),o.node.addEventListener("click",z,!0);let q=()=>[function(e,t,o){var n,l;let r=[];for(let t=0;t<e.length;t++){let i=e[t],a=o.has(t)?" open":"";if("thinking"===i.kind){let e=i.text.trim();if(!e)continue;let o=e.split("\n").map(e=>e.trim()?`> ${e}`:">").join("\n");r.push(`<details class="trytosolveit-trace-${t}"${a}>
<summary>Thinking</summary>

${o}

</details>`);continue}let s="";try{s=JSON.stringify(null!=(n=i.arguments)?n:{},null,2)}catch(e){s=String(i.arguments)}let d=void 0===i.result?"_Running…_":`<pre><code>${R(null!=(l=i.result)?l:"")}</code></pre>`;r.push(`<details class="trytosolveit-trace-${t}"${a}>
<summary>Tool call: <code>${R(i.name)}</code></summary>

**Arguments**

<pre><code>${R(s)}</code></pre>

**Result**

${d}

</details>`)}return r.length?`<details${t?" open":""}>
${B}

${r.join("\n\n")}

</details>`:""}(E,L,$),_].filter(Boolean).join("\n\n");try{if(await y,f.signal.aborted)return;if(o.node.classList.remove(A),g.executionState="running",o.node.classList.add(w),x=function(e){if(!e)return()=>void 0;let t=()=>{var t;e.isDisposed||null==(t=e._updateStatus)||t.call(e,"busy")},o=(e,o)=>{"idle"===o&&t()};return t(),e.statusChanged.connect(o),()=>{var t;e.statusChanged.disconnect(o),e.isDisposed||null==(t=e._updateStatus)||t.call(e,"idle")}}(b),null==b?void 0:b.interrupt){let e=b.interrupt;b.interrupt=()=>(C=!0,f.abort(),e.call(b)),k=()=>{b.interrupt=e}}let l=u.toJSON(),r=0,h=(e=!1)=>{let t=Date.now();if(e||!(t-r<80)){r=t;try{D(o,q()||`_${j}_`,S||void 0,I)}catch(e){}}};h(!0);let v=a.ServerConnection.makeSettings(),M=i.URLExt.join(v.baseUrl,"trytosolveit","prompt"),P=await a.ServerConnection.makeRequest(M,{method:"POST",body:JSON.stringify({path:t.context.path,cell_id:m,cells:l.cells.map(e=>{var t;return{...e,outputs:(null!=(t=e.outputs)?t:[]).map(e=>{var t;if("stream"===e.output_type||"error"===e.output_type)return e;let o=null!=(t=e.data)?t:{},n={};for(let e of["text/plain","text/markdown"])void 0!==o[e]&&(n[e]=o[e]);return{output_type:e.output_type,data:n}})}})}),signal:f.signal},v);if(!P.ok){let l=await P.json().catch(()=>({}));if("no_api_key"===l.reason&&n){if(N.delete(m),D(o,"_No API key yet — opening AI settings…_"),await T())return e(t,o,!1);D(o,"**AI error:** no API key yet. Add one with the AI settings button on the notebook toolbar.");return}throw Error(l.message||l.error||P.statusText)}if(!P.body)throw Error("the server did not stream a response");let $=P.body.getReader(),O=new TextDecoder,B="";for(;;){let{done:e,value:t}=await $.read();if(e)break;B+=O.decode(t,{stream:!0});for(let e=B.indexOf("\n");e>=0;e=B.indexOf("\n")){let t=B.slice(0,e).trim();if(B=B.slice(e+1),!t)continue;let o=JSON.parse(t);if("text"===o.type)_+=o.text,j="";else if("thinking"===o.type){let e="string"==typeof o.text?o.text:"";if(e){let t=E[E.length-1];(null==t?void 0:t.kind)==="thinking"?t.text+=e:E.push({kind:"thinking",text:e})}j=""}else if("tool"===o.type)E.push({kind:"tool",id:"string"==typeof o.id?o.id:void 0,name:String(null!=(s=o.name)?s:""),arguments:o.arguments&&"object"==typeof o.arguments?o.arguments:{}}),j=`Running \`${o.name}\`…`;else if("tool_result"===o.type)for(let e=E.length-1;e>=0;e--){let t=E[e];if("tool"===t.kind&&(!o.id||t.id===o.id)&&void 0===t.result){t.result=String(null!=(d=o.result)?d:"");break}}else if("done"===o.type){S=o.model||"",I=null!=(c=o.tools)?c:[];let e=0;for(let t of E){if("tool"!==t.kind)continue;let o=I[e++];o&&(void 0===t.result&&(t.result=o.result),t.name||(t.name=o.name),Object.keys(t.arguments).length||(t.arguments=null!=(p=o.arguments)?p:{}))}}else if("error"===o.type)throw Error(o.message);h()}}L=!1,h(!0)}catch(t){if(L=!1,f.signal.aborted){if(C)try{let e=q();D(o,e?`${e}

*Interrupted.*`:"*Interrupted.*")}catch(e){}return}let e=t instanceof Error?t.message:String(t);try{D(o,`**AI error:** ${e}`)}catch(e){}}finally{o.node.removeEventListener("toggle",U,!0),o.node.removeEventListener("click",z,!0),null==k||k(),x(),o.node.classList.remove(w),g.executionState="idle",N.get(m)===f&&(N.delete(m),o.node.classList.remove(A)),P-=1,v()}}(s,e);else if("prompt"===L(e).type)continue;else if(!await r(t,[e],...n))return!1;return!0}(e,d,p,c,o);return n(d,u),m}}let W={id:"trytosolveit:plugin",autoStart:!0,requires:[l.INotebookTracker],optional:[n.ICommandPalette],activate:(e,t,o)=>{let{commands:i}=e,a=()=>{var e;return null==(e=t.currentWidget)?void 0:e.content},s=l.NotebookActions,d=s.runCells,c={run:s.run,runAndAdvance:s.runAndAdvance,runAndInsert:s.runAndInsert,runAll:s.runAll,runAllAbove:s.runAllAbove,runAllBelow:s.runAllBelow};for(let n of(s.run=J(e,c.run,d,()=>void 0),s.runAndAdvance=J(e,c.runAndAdvance,d,(e,t)=>{var o;let n=t>=0?Math.min(t,e.widgets.length-1):e.activeCellIndex;e.widgets[n+1]||null==(o=e.model)||o.sharedModel.insertCell(n+1,{cell_type:"code",metadata:{trusted:!0}}),e.activeCellIndex=n+1,e.mode="edit"}),s.runAndInsert=J(e,c.runAndInsert,d,e=>{l.NotebookActions.insertBelow(e),e.mode="edit"}),s.runAll=J(e,c.runAll,d,e=>{e.activeCellIndex=e.widgets.length,e.deselectAll()},e=>e.widgets,!0),s.runAllAbove=J(e,c.runAllAbove,d,e=>e.deselectAll(),e=>e.widgets.slice(0,e.activeCellIndex),!0),s.runAllBelow=J(e,c.runAllBelow,d,e=>{e.activeCellIndex=e.widgets.length,e.deselectAll()},e=>e.widgets.slice(e.activeCellIndex),!0),s.runCells=async(e,t,...o)=>{let n=t.filter(e=>"prompt"!==L(e).type);return!n.length||d(e,n,...o)},i.addCommand("trytosolveit:insert-prompt",{label:"Insert AI prompt cell",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=a();if(!e)return;let t=e.activeCell;((null==t?void 0:t.model.type)!=="code"||"prompt"===L(t).type||""!==t.model.sharedModel.getSource().trim())&&l.NotebookActions.insertBelow(e);let o=e.activeCell;o&&($(o,{...L(o),type:"prompt"}),e.mode="edit")}}),i.addCommand("trytosolveit:toggle-prompt",{label:"Mark as AI prompt",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=a(),o=t.activeCell;if(!e||!o)return;let n=L(o);if("prompt"===n.type){delete n.type,$(o,n);return}"code"!==o.model.type&&l.NotebookActions.changeCellType(e,"code");let r=e.activeCell;r&&$(r,{...L(r),type:"prompt"})}}),i.addCommand("trytosolveit:toggle-skip",{label:"Hide cell from AI context",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=t.activeCell;e&&O(e,{skipped:!L(e).skipped})}}),i.addCommand("trytosolveit:toggle-pin",{label:"Pin cell in AI context",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=t.activeCell;e&&O(e,{pinned:!L(e).pinned})}}),i.addCommand("trytosolveit:extract-code",{label:"Extract code blocks as cells",isEnabled:()=>{let e=t.activeCell;return!!e&&"prompt"===L(e).type&&z(U(e)).length>0},execute:()=>{let e=a(),o=t.activeCell,n=null==e?void 0:e.model;if(!e||!o||!n)return;let l=z(U(o)),r=e.activeCellIndex;l.forEach((e,t)=>{n.sharedModel.insertCell(r+1+t,{cell_type:"code",source:e,metadata:{trusted:!0}})}),l.length&&(e.activeCellIndex=r+1,e.mode="command")}}),i.addCommand("trytosolveit:settings",{label:"Set up model and API key…",caption:"Choose the model and store the key on this server",execute:()=>{T()}}),["trytosolveit:insert-prompt","trytosolveit:toggle-prompt","trytosolveit:toggle-skip","trytosolveit:toggle-pin","trytosolveit:extract-code","trytosolveit:settings"]))e.contextMenu.addItem({command:n,selector:".jp-Notebook .jp-Cell",rank:10}),null==o||o.addItem({command:n,category:"TryToSolveIt"});i.addKeyBinding({command:"trytosolveit:toggle-prompt",keys:["P"],selector:".jp-Notebook.jp-mod-commandMode"}),i.addKeyBinding({command:"trytosolveit:insert-prompt",keys:["Shift P"],selector:".jp-Notebook.jp-mod-commandMode"}),i.addKeyBinding({command:"trytosolveit:extract-code",keys:["W"],selector:".jp-Notebook.jp-mod-commandMode"});let p=new WeakSet,u=e=>{var t,o;let a=e.content;e.toolbar.node.dataset.aiSettings||(e.toolbar.node.dataset.aiSettings="true",e.toolbar.addItem("trytosolveit-settings",new n.ToolbarButton({icon:r.settingsIcon,tooltip:"TryToSolveIt: model and API key",onClick:()=>{i.execute("trytosolveit:settings")}})));let s=()=>{if(e.isDisposed)return;let t=(()=>{let t=e.toolbar.node.querySelector(".jp-Notebook-toolbarCellTypeDropdown select");if(t&&!Array.from(t.options).some(e=>"prompt"===e.value)){let e=document.createElement("option");e.value="prompt",e.textContent="Prompt",t.appendChild(e)}return t})();if(!t)return;let o=a.widgets.filter(e=>a.isSelectedOrActive(e));if(o.length&&o.every(e=>"prompt"===L(e).type))t.value="prompt",t.dataset.aiPrompt="true";else if(t.dataset.aiPrompt){delete t.dataset.aiPrompt;let e=new Set(o.map(e=>e.model.type));t.value=1===e.size?Array.from(e)[0]:"-"}},d=()=>{s(),requestAnimationFrame(s),window.setTimeout(s,50)};e.toolbar.node.dataset.aiCellType||(e.toolbar.node.dataset.aiCellType="true",a.activeCellChanged.connect(d),a.selectionChanged.connect(d),e.toolbar.node.addEventListener("change",e=>{let t=e.target;if(!t.closest(".jp-Notebook-toolbarCellTypeDropdown"))return;let o=t.value,n=a.widgets.filter(e=>a.isSelectedOrActive(e));if("prompt"===o){e.stopPropagation(),e.preventDefault(),n.some(e=>"code"!==e.model.type)&&l.NotebookActions.changeCellType(a,"code");let t=new Set(n.map(e=>e.model.id));a.widgets.forEach(e=>{t.has(e.model.id)&&O(e,{type:"prompt"})}),a.activate(),d()}else"-"!==o&&n.forEach(e=>{if("prompt"===L(e).type){let t=L(e);delete t.type,$(e,t)}})},!0));let c=()=>{a.widgets.forEach(e=>{if("code"!==e.model.type&&"prompt"===L(e).type){let t=L(e);delete t.type,$(e,t)}let t="prompt"===L(e).type;if("code"===e.model.type&&e.editor&&t){let t=e.editor.model;if(!_.has(t)){_.add(t);let o=e.editor;o.host.addEventListener("keydown",t=>{var n;"prompt"!==L(e).type||"Enter"!==t.key||t.shiftKey||t.ctrlKey||t.altKey||t.metaKey||t.isComposing||(t.preventDefault(),t.stopPropagation(),null==(n=o.replaceSelection)||n.call(o,"\n"))},!0)}}e.node.classList.toggle("jp-ai-prompt",t),p.has(e.model)||(p.add(e.model),e.model.metadataChanged.connect(c))}),d()};c(),null==(t=a.model)||t.cells.changed.connect(c),null==(o=a.model)||o.metadataChanged.connect(c)};t.forEach(u),t.widgetAdded.connect((e,t)=>u(t))}}},646(e,t,o){var n=o(601),l=o.n(n),r=o(314),i=(o.n(r))()(l());i.push([e.id,`/* Prompt cells: accent bar + "AI" in the execution-count gutter. */
.jp-Notebook .jp-Cell.jp-ai-prompt {
  box-shadow: inset 3px 0 0 var(--jp-brand-color1);
}

.jp-Notebook .jp-Cell.jp-ai-prompt .jp-InputPrompt {
  font-size: 0;
}

.jp-Notebook .jp-Cell.jp-ai-prompt .jp-InputPrompt::after {
  content: "AI";
  font-size: var(--jp-ui-font-size1, 13px);
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--jp-brand-color1);
}

/* While the answer is being written the cell is busy, like a running cell. */
.jp-Notebook .jp-Cell.jp-ai-prompt.jp-ai-prompt-busy .jp-InputPrompt::after {
  content: "AI…";
  animation: jp-ai-pulse 1.1s ease-in-out infinite;
}

@keyframes jp-ai-pulse {
  50% {
    opacity: 0.25;
  }
}

/* A prompt waiting for the one in flight to finish. */
.jp-Notebook .jp-Cell.jp-ai-prompt.jp-ai-prompt-queued .jp-InputPrompt::after {
  content: "AI…";
  animation: none;
  opacity: 0.45;
}

/* A prompt is prose, so use the same font and size as a markdown cell. */
.jp-Notebook .jp-Cell.jp-ai-prompt .jp-InputArea-editor .cm-content {
  font-family: var(--jp-content-font-family);
  font-size: var(--jp-content-font-size1);
  line-height: var(--jp-content-line-height);
}

/* Prose, not code: no syntax colours. */
.jp-Notebook .jp-Cell.jp-ai-prompt .jp-InputArea-editor .cm-content span {
  color: inherit !important;
  font-style: inherit !important;
  font-weight: inherit !important;
}

/* Settings form: three columns shorter than a full dialog width. */
.trytosolveit-form {
  min-width: 440px;
  max-width: 560px;
}

.trytosolveit-form-grid {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 10px 14px;
  align-items: start;
}

.trytosolveit-form-label {
  padding-top: 6px;
  color: var(--jp-ui-font-color1);
  font-size: var(--jp-ui-font-size1);
}

.trytosolveit-form-control input,
.trytosolveit-form-control select {
  width: 100%;
  box-sizing: border-box;
}

.trytosolveit-form-row {
  display: flex;
  gap: 6px;
}

.trytosolveit-form-row input {
  flex: 1;
  min-width: 0;
}

.trytosolveit-form-hint,
.trytosolveit-form-note {
  margin-top: 4px;
  font-size: var(--jp-ui-font-size0);
  color: var(--jp-ui-font-color2);
}

.trytosolveit-form-note {
  margin-top: 16px;
  word-break: break-word;
}

.trytosolveit-form-note.jp-mod-error {
  color: var(--jp-error-color1);
}
`,""]),o.d(t,{},{A:i})},314(e){e.exports=function(e){var t=[];return t.toString=function(){return this.map(function(t){var o="",n=void 0!==t[5];return t[4]&&(o+="@supports (".concat(t[4],") {")),t[2]&&(o+="@media ".concat(t[2]," {")),n&&(o+="@layer".concat(t[5].length>0?" ".concat(t[5]):""," {")),o+=e(t),n&&(o+="}"),t[2]&&(o+="}"),t[4]&&(o+="}"),o}).join("")},t.i=function(e,o,n,l,r){"string"==typeof e&&(e=[[null,e,void 0]]);var i={};if(n)for(var a=0;a<this.length;a++){var s=this[a][0];null!=s&&(i[s]=!0)}for(var d=0;d<e.length;d++){var c=[].concat(e[d]);n&&i[c[0]]||(void 0!==r&&(void 0===c[5]||(c[1]="@layer".concat(c[5].length>0?" ".concat(c[5]):""," {").concat(c[1],"}")),c[5]=r),o&&(c[2]&&(c[1]="@media ".concat(c[2]," {").concat(c[1],"}")),c[2]=o),l&&(c[4]?(c[1]="@supports (".concat(c[4],") {").concat(c[1],"}"),c[4]=l):c[4]="".concat(l)),t.push(c))}},t}},601(e){e.exports=function(e){return e[1]}},72(e){var t=[];function o(e){for(var o=-1,n=0;n<t.length;n++)if(t[n].identifier===e){o=n;break}return o}function n(e,n){for(var l={},r=[],i=0;i<e.length;i++){var a=e[i],s=n.base?a[0]+n.base:a[0],d=l[s]||0,c="".concat(s," ").concat(d);l[s]=d+1;var p=o(c),u={css:a[1],media:a[2],sourceMap:a[3],supports:a[4],layer:a[5]};if(-1!==p)t[p].references++,t[p].updater(u);else{var m=function(e,t){var o=t.domAPI(t);return o.update(e),function(t){t?(t.css!==e.css||t.media!==e.media||t.sourceMap!==e.sourceMap||t.supports!==e.supports||t.layer!==e.layer)&&o.update(e=t):o.remove()}}(u,n);n.byIndex=i,t.splice(i,0,{identifier:c,updater:m,references:1})}r.push(c)}return r}e.exports=function(e,l){var r=n(e=e||[],l=l||{});return function(e){e=e||[];for(var i=0;i<r.length;i++){var a=o(r[i]);t[a].references--}for(var s=n(e,l),d=0;d<r.length;d++){var c=o(r[d]);0===t[c].references&&(t[c].updater(),t.splice(c,1))}r=s}}},659(e){var t={};e.exports=function(e,o){var n=function(e){if(void 0===t[e]){var o=document.querySelector(e);if(window.HTMLIFrameElement&&o instanceof window.HTMLIFrameElement)try{o=o.contentDocument.head}catch(e){o=null}t[e]=o}return t[e]}(e);if(!n)throw Error("Couldn't find a style target. This probably means that the value for the 'insert' parameter is invalid.");n.appendChild(o)}},540(e){e.exports=function(e){var t=document.createElement("style");return e.setAttributes(t,e.attributes),e.insert(t,e.options),t}},56(e,t,o){e.exports=function(e){var t=o.nc;t&&e.setAttribute("nonce",t)}},825(e){e.exports=function(e){if("u"<typeof document)return{update:function(){},remove:function(){}};var t=e.insertStyleElement(e);return{update:function(o){var n,l,r;n="",o.supports&&(n+="@supports (".concat(o.supports,") {")),o.media&&(n+="@media ".concat(o.media," {")),(l=void 0!==o.layer)&&(n+="@layer".concat(o.layer.length>0?" ".concat(o.layer):""," {")),n+=o.css,l&&(n+="}"),o.media&&(n+="}"),o.supports&&(n+="}"),(r=o.sourceMap)&&"u">typeof btoa&&(n+="\n/*# sourceMappingURL=data:application/json;base64,".concat(btoa(unescape(encodeURIComponent(JSON.stringify(r))))," */")),e.styleTagTransform(n,t,e.options)},remove:function(){var e;null===(e=t).parentNode||e.parentNode.removeChild(e)}}}},113(e){e.exports=function(e,t){if(t.styleSheet)t.styleSheet.cssText=e;else{for(;t.firstChild;)t.removeChild(t.firstChild);t.appendChild(document.createTextNode(e))}}}}]);