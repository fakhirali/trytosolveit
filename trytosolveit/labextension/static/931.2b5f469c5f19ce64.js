"use strict";(self.rspackChunktrytosolveit=self.rspackChunktrytosolveit||[]).push([[931],{238(e,t,o){o.r(t),o.d(t,{default:()=>H});var n=o(331),r=o(879),l=o(205),i=o(832),a=o(85),s=o(660),d=o(72),c=o.n(d),p=o(825),u=o.n(p),m=o(659),h=o.n(m),f=o(56),y=o.n(f),v=o(540),g=o.n(v),b=o(113),k=o.n(b),C=o(646),_={};_.styleTagTransform=k(),_.setAttributes=y(),_.insert=h().bind(null,"head"),_.domAPI=u(),_.insertStyleElement=g(),c()(C.A,_),C.A&&C.A.locals&&C.A.locals;let x="jp-ai-prompt-busy",A="jp-ai-prompt-queued",w=new WeakSet;function j(e){return i.URLExt.join(a.ServerConnection.makeSettings().baseUrl,"trytosolveit",e)}let S=0;class I extends s.Widget{constructor(e){super(),this._provider=document.createElement("select"),this._baseUrl=document.createElement("input"),this._model=document.createElement("input"),this._key=document.createElement("input"),this._models=document.createElement("datalist"),this._note=document.createElement("div"),this.addClass("trytosolveit-form");let t=document.createElement("div");t.className="trytosolveit-form-grid",this.node.appendChild(t);let o=(e,o,n)=>{let r=document.createElement("label");r.className="trytosolveit-form-label",r.textContent=e,t.appendChild(r);let l=document.createElement("div");if(l.className="trytosolveit-form-control",l.appendChild(o),n){let e=document.createElement("div");e.className="trytosolveit-form-hint",e.textContent=n,l.appendChild(e)}t.appendChild(l)};for(let[e,t]of[["openai","OpenAI-compatible"],["anthropic","Anthropic"]]){let o=document.createElement("option");o.value=e,o.textContent=t,this._provider.appendChild(o)}this._provider.value="anthropic"===e.provider?"anthropic":"openai",this._baseUrl.type="url",this._baseUrl.value="anthropic"===e.provider?"":e.base_url,this._baseUrl.placeholder="https://api.openai.com/v1",this._baseUrl.spellcheck=!1,this._model.type="text",this._model.value=e.model,this._model.placeholder="model name",this._model.spellcheck=!1,this._models.id=`trytosolveit-models-${++S}`,this._model.setAttribute("list",this._models.id);let n=document.createElement("div");n.className="trytosolveit-form-row",n.appendChild(this._model),n.appendChild(this._models);let r=document.createElement("button");r.type="button",r.className="jp-mod-styled",r.textContent="Load list",r.title="Ask the provider which models this key can use",r.addEventListener("click",()=>{this._loadModels(r)}),n.appendChild(r),this._key.type="password",this._key.autocomplete="off",this._key.spellcheck=!1,this._key.value="",this._key.placeholder=e.api_key_set?"••••••••  saved — leave blank to keep it":"paste your API key",o("Provider",this._provider,"Use Anthropic for a Claude key, OpenAI-compatible for everything else."),o("Base URL",this._baseUrl,"The provider API root, ending at /v1."),o("Model",n,"Name the model this key may call."),o("API key",this._key,"Stored on this Jupyter server, never in the notebook or in git."),this._note.className="trytosolveit-form-note",this.node.appendChild(this._note),this._say(`Saved in ${e.config_path} (mode 600).`),this._provider.addEventListener("change",()=>this._syncProvider()),this._syncProvider()}value(){let e={provider:this._provider.value,model:this._model.value.trim()},t=this._baseUrl.value.trim();t&&(e.base_url=t);let o=this._key.value.trim();return o&&(e.api_key=o),e}_syncProvider(){let e="anthropic"===this._provider.value;this._baseUrl.disabled=e,e?this._baseUrl.placeholder="https://api.anthropic.com (fixed)":this._baseUrl.value||(this._baseUrl.placeholder="https://api.openai.com/v1")}_say(e,t=!1){this._note.textContent=e,this._note.classList.toggle("jp-mod-error",t)}async _loadModels(e){e.disabled=!0,this._say("Loading models…");try{let e=await a.ServerConnection.makeRequest(j("models"),{method:"POST",body:JSON.stringify(this.value())},a.ServerConnection.makeSettings()),t=await e.json().catch(()=>({}));if(!e.ok)throw Error(t.message||e.statusText);let o=Array.isArray(t.models)?t.models:[];this._models.innerHTML="",o.forEach(e=>{let t=document.createElement("option");t.value=e,this._models.appendChild(t)}),this._say(o.length?`${o.length} models found — start typing in Model.`:"The provider listed no models for this key.")}catch(e){this._say(e instanceof Error?e.message:String(e),!0)}finally{e.disabled=!1}}}let E=null;async function T(){try{return await async function(){if(E)return E;E=(async()=>{let e=new I(await async function(){let e=await a.ServerConnection.makeRequest(j("config"),{},a.ServerConnection.makeSettings());if(!e.ok)throw Error(`could not read the TryToSolveIt settings (${e.status})`);return await e.json()}()),t=new n.Dialog({title:"TryToSolveIt settings",body:e,buttons:[n.Dialog.cancelButton(),n.Dialog.okButton({label:"Save"})]});if(!(await t.launch()).button.accept)return!1;let o=await a.ServerConnection.makeRequest(j("config"),{method:"POST",body:JSON.stringify(e.value())},a.ServerConnection.makeSettings());if(!o.ok)throw Error((await o.json().catch(()=>({}))).message||o.statusText);return!0})();try{return await E}finally{E=null}}()}catch(e){return(0,n.showErrorMessage)("TryToSolveIt",e instanceof Error?e.message:String(e)),!1}}let N=new Map,P=Promise.resolve(),M=0;function O(e){let t=e.model.sharedModel.getMetadata("ai");return t&&"object"==typeof t&&!Array.isArray(t)?t:{}}function L(e,t){e.model.sharedModel.setMetadata("ai",t)}function $(e,t){L(e,{...O(e),...t})}function U(e,t,o,n){let r=e.model,l={...o?{model:o}:{},...(null==n?void 0:n.length)?{tools:n}:{}};r.sharedModel.setOutputs([{output_type:"display_data",data:{"text/markdown":t,"text/plain":t},metadata:Object.keys(l).length?{ai:l}:{}}])}let B="<summary>Thinking and tool calls</summary>";function D(e){return e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function R(e){return e.model.sharedModel.getOutputs().filter(e=>"display_data"===e.output_type||"execute_result"===e.output_type).map(e=>{var t;let o=(null!=(t=e.data)?t:{})["text/markdown"];return function(e){let t,o=e.replace(/^\s+/,"");if(!o.startsWith("<details"))return e;let n=o.indexOf(B);if(n<0||n>120)return e;let r=/<\/?details\b[^>]*>/gi,l=0;for(;null!==(t=r.exec(o));)if(0===(l+=t[0].startsWith("</")?-1:1))return o.slice(r.lastIndex).replace(/^\s+/,"");return e}("string"==typeof o?o:Array.isArray(o)?o.join(""):"")}).join("\n")}function q(e){let t,o=[],n=/```[^\n]*\n([\s\S]*?)```/g;for(;null!==(t=n.exec(e));){let e=t[1].replace(/\s+$/,"");e.trim()&&o.push(e)}return o}function z(e){return"prompt"===O(e).type&&""!==e.model.sharedModel.getSource().trim()}function J(e){return e.length>0&&e.every(e=>"prompt"===O(e).type&&!z(e))}async function W(e,t,o,n,l){let s=t.model?function(e,t){for(let o of e.shell.widgets("main"))if(o instanceof r.NotebookPanel&&o.content.model===t)return o;return null}(e,t.model):null;for(let e of o)if(z(e))s&&await async function e(t,o,n=!0){var r,l,s,d,c,p;let u=t.context.model;if(!u||""===o.model.sharedModel.getSource().trim())return;let m=o.model.id;null==(r=N.get(m))||r.abort();let h=new AbortController;N.set(m,h);let f=M>0;M+=1;let y=P,v=()=>void 0;P=new Promise(e=>{v=e});let g=o.model;if(f){o.node.classList.add(A);try{U(o,"_Queued…_")}catch(e){}}let b=null==(l=t.sessionContext.session)?void 0:l.kernel,k=null,C=!1,_=()=>void 0,w="",j="Thinking…",S="",I=[],E=[],O=!1,L=()=>[function(e,t){var o,n;let r=[];for(let l of e){if("thinking"===l.kind){let e=l.text.trim();if(!e)continue;let o=e.split("\n").map(e=>e.trim()?`> ${e}`:">").join("\n");r.push(`<details${t?" open":""}>
<summary>Thinking</summary>

${o}

</details>`);continue}let e="";try{e=JSON.stringify(null!=(o=l.arguments)?o:{},null,2)}catch(t){e=String(l.arguments)}let i=void 0===l.result,a=i?t?"_Running…_":"_No result_":`<pre><code>${D(null!=(n=l.result)?n:"")}</code></pre>`;r.push(`<details${t&&i?" open":""}>
<summary>Tool call: <code>${D(l.name)}</code></summary>

**Arguments**

<pre><code>${D(e)}</code></pre>

**Result**

${a}

</details>`)}return r.length?`<details${t?" open":""}>
${B}

${r.join("\n\n")}

</details>`:""}(E,!O),w].filter(Boolean).join("\n\n");try{if(await y,h.signal.aborted)return;if(o.node.classList.remove(A),g.executionState="running",o.node.classList.add(x),_=function(e){if(!e)return()=>void 0;let t=()=>{var t;e.isDisposed||null==(t=e._updateStatus)||t.call(e,"busy")},o=(e,o)=>{"idle"===o&&t()};return t(),e.statusChanged.connect(o),()=>{var t;e.statusChanged.disconnect(o),e.isDisposed||null==(t=e._updateStatus)||t.call(e,"idle")}}(b),null==b?void 0:b.interrupt){let e=b.interrupt;b.interrupt=()=>(C=!0,h.abort(),e.call(b)),k=()=>{b.interrupt=e}}let r=u.toJSON(),l=0,f=(e=!1)=>{let t=Date.now();if(e||!(t-l<80)){l=t;try{U(o,L()||`_${j}_`,S||void 0,I)}catch(e){}}};f(!0);let v=a.ServerConnection.makeSettings(),P=i.URLExt.join(v.baseUrl,"trytosolveit","prompt"),M=await a.ServerConnection.makeRequest(P,{method:"POST",body:JSON.stringify({path:t.context.path,cell_id:m,cells:r.cells.map(e=>{var t;return{...e,outputs:(null!=(t=e.outputs)?t:[]).map(e=>{var t;if("stream"===e.output_type||"error"===e.output_type)return e;let o=null!=(t=e.data)?t:{},n={};for(let e of["text/plain","text/markdown"])void 0!==o[e]&&(n[e]=o[e]);return{output_type:e.output_type,data:n}})}})}),signal:h.signal},v);if(!M.ok){let r=await M.json().catch(()=>({}));if("no_api_key"===r.reason&&n){if(N.delete(m),U(o,"_No API key yet — opening AI settings…_"),await T())return e(t,o,!1);U(o,"**AI error:** no API key yet. Add one with the AI settings button on the notebook toolbar.");return}throw Error(r.message||r.error||M.statusText)}if(!M.body)throw Error("the server did not stream a response");let $=M.body.getReader(),B=new TextDecoder,D="";for(;;){let{done:e,value:t}=await $.read();if(e)break;D+=B.decode(t,{stream:!0});for(let e=D.indexOf("\n");e>=0;e=D.indexOf("\n")){let t=D.slice(0,e).trim();if(D=D.slice(e+1),!t)continue;let o=JSON.parse(t);if("text"===o.type)w+=o.text,j="";else if("thinking"===o.type){let e="string"==typeof o.text?o.text:"";if(e){let t=E[E.length-1];(null==t?void 0:t.kind)==="thinking"?t.text+=e:E.push({kind:"thinking",text:e})}j=""}else if("tool"===o.type)E.push({kind:"tool",id:"string"==typeof o.id?o.id:void 0,name:String(null!=(s=o.name)?s:""),arguments:o.arguments&&"object"==typeof o.arguments?o.arguments:{}}),j=`Running \`${o.name}\`…`;else if("tool_result"===o.type)for(let e=E.length-1;e>=0;e--){let t=E[e];if("tool"===t.kind&&(!o.id||t.id===o.id)&&void 0===t.result){t.result=String(null!=(d=o.result)?d:"");break}}else if("done"===o.type){S=o.model||"",I=null!=(c=o.tools)?c:[];let e=0;for(let t of E){if("tool"!==t.kind)continue;let o=I[e++];o&&(void 0===t.result&&(t.result=o.result),t.name||(t.name=o.name),Object.keys(t.arguments).length||(t.arguments=null!=(p=o.arguments)?p:{}))}}else if("error"===o.type)throw Error(o.message);f()}}O=!0,f(!0)}catch(t){if(h.signal.aborted){if(C){O=!0;try{let e=L();U(o,e?`${e}

*Interrupted.*`:"*Interrupted.*")}catch(e){}}return}let e=t instanceof Error?t.message:String(t);try{U(o,`**AI error:** ${e}`)}catch(e){}}finally{null==k||k(),_(),o.node.classList.remove(x),g.executionState="idle",N.get(m)===h&&(N.delete(m),o.node.classList.remove(A)),M-=1,v()}}(s,e);else if("prompt"===O(e).type)continue;else if(!await l(t,[e],...n))return!1;return!0}function K(e,t,o,n,r){return async(l,...i)=>{let a=r?r(l):l.selectedCells.length?l.selectedCells:l.activeCell?[l.activeCell]:[];if(!a.some(z))return J(a)?(n(l,l.activeCellIndex),!0):t(l,...i);let s=l.activeCellIndex,d=W(e,l,a,i,o);return n(l,s),d}}let H={id:"trytosolveit:plugin",autoStart:!0,requires:[r.INotebookTracker],optional:[n.ICommandPalette],activate:(e,t,o)=>{let{commands:i}=e,a=()=>{var e;return null==(e=t.currentWidget)?void 0:e.content},s=r.NotebookActions,d=s.runCells,c={run:s.run,runAndAdvance:s.runAndAdvance,runAndInsert:s.runAndInsert,runAll:s.runAll,runAllAbove:s.runAllAbove,runAllBelow:s.runAllBelow};for(let n of(s.run=K(e,c.run,d,()=>void 0),s.runAndAdvance=K(e,c.runAndAdvance,d,(e,t)=>{var o;let n=t>=0?Math.min(t,e.widgets.length-1):e.activeCellIndex,r=e.widgets[n+1];((null==r?void 0:r.model.type)!=="code"||z(r)||""!==r.model.sharedModel.getSource().trim())&&null!=(o=e.model)&&o.sharedModel.insertCell(n+1,{cell_type:"code",metadata:{trusted:!0}}),e.activeCellIndex=n+1,e.mode="edit"}),s.runAndInsert=K(e,c.runAndInsert,d,e=>{r.NotebookActions.insertBelow(e),e.mode="edit"}),s.runAll=K(e,c.runAll,d,e=>{e.activeCellIndex=e.widgets.length,e.deselectAll()},e=>e.widgets),s.runAllAbove=K(e,c.runAllAbove,d,e=>e.deselectAll(),e=>e.widgets.slice(0,e.activeCellIndex)),s.runAllBelow=K(e,c.runAllBelow,d,e=>{e.activeCellIndex=e.widgets.length,e.deselectAll()},e=>e.widgets.slice(e.activeCellIndex)),s.runCells=async(t,o,...n)=>o.some(z)?W(e,t,o,n,d):!!J(o)||d(t,o,...n),i.addCommand("trytosolveit:insert-prompt",{label:"Insert AI prompt cell",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=a();if(!e)return;let t=e.activeCell;((null==t?void 0:t.model.type)!=="code"||"prompt"===O(t).type||""!==t.model.sharedModel.getSource().trim())&&r.NotebookActions.insertBelow(e);let o=e.activeCell;o&&(L(o,{...O(o),type:"prompt"}),e.mode="edit")}}),i.addCommand("trytosolveit:toggle-prompt",{label:"Mark as AI prompt",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=a(),o=t.activeCell;if(!e||!o)return;let n=O(o);if("prompt"===n.type){delete n.type,L(o,n);return}"code"!==o.model.type&&r.NotebookActions.changeCellType(e,"code");let l=e.activeCell;l&&L(l,{...O(l),type:"prompt"})}}),i.addCommand("trytosolveit:toggle-skip",{label:"Hide cell from AI context",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=t.activeCell;e&&$(e,{skipped:!O(e).skipped})}}),i.addCommand("trytosolveit:toggle-pin",{label:"Pin cell in AI context",isEnabled:()=>null!=t.activeCell,execute:()=>{let e=t.activeCell;e&&$(e,{pinned:!O(e).pinned})}}),i.addCommand("trytosolveit:extract-code",{label:"Extract code blocks as cells",isEnabled:()=>{let e=t.activeCell;return!!e&&"prompt"===O(e).type&&q(R(e)).length>0},execute:()=>{let e=a(),o=t.activeCell,n=null==e?void 0:e.model;if(!e||!o||!n)return;let r=q(R(o)),l=e.activeCellIndex;r.forEach((e,t)=>{n.sharedModel.insertCell(l+1+t,{cell_type:"code",source:e,metadata:{trusted:!0}})}),r.length&&(e.activeCellIndex=l+1,e.mode="command")}}),i.addCommand("trytosolveit:settings",{label:"Set up model and API key…",caption:"Choose the model and store the key on this server",execute:()=>{T()}}),["trytosolveit:insert-prompt","trytosolveit:toggle-prompt","trytosolveit:toggle-skip","trytosolveit:toggle-pin","trytosolveit:extract-code","trytosolveit:settings"]))e.contextMenu.addItem({command:n,selector:".jp-Notebook .jp-Cell",rank:10}),null==o||o.addItem({command:n,category:"TryToSolveIt"});i.addKeyBinding({command:"trytosolveit:toggle-prompt",keys:["P"],selector:".jp-Notebook.jp-mod-commandMode"}),i.addKeyBinding({command:"trytosolveit:insert-prompt",keys:["Shift P"],selector:".jp-Notebook.jp-mod-commandMode"}),i.addKeyBinding({command:"trytosolveit:extract-code",keys:["W"],selector:".jp-Notebook.jp-mod-commandMode"});let p=new WeakSet,u=e=>{var t,o;let a=e.content;e.toolbar.node.dataset.aiSettings||(e.toolbar.node.dataset.aiSettings="true",e.toolbar.addItem("trytosolveit-settings",new n.ToolbarButton({icon:l.settingsIcon,tooltip:"TryToSolveIt: model and API key",onClick:()=>{i.execute("trytosolveit:settings")}})));let s=()=>{if(e.isDisposed)return;let t=(()=>{let t=e.toolbar.node.querySelector(".jp-Notebook-toolbarCellTypeDropdown select");if(t&&!Array.from(t.options).some(e=>"prompt"===e.value)){let e=document.createElement("option");e.value="prompt",e.textContent="Prompt",t.appendChild(e)}return t})();if(!t)return;let o=a.widgets.filter(e=>a.isSelectedOrActive(e));if(o.length&&o.every(e=>"prompt"===O(e).type))t.value="prompt",t.dataset.aiPrompt="true";else if(t.dataset.aiPrompt){delete t.dataset.aiPrompt;let e=new Set(o.map(e=>e.model.type));t.value=1===e.size?Array.from(e)[0]:"-"}},d=()=>{s(),requestAnimationFrame(s),window.setTimeout(s,50)};e.toolbar.node.dataset.aiCellType||(e.toolbar.node.dataset.aiCellType="true",a.activeCellChanged.connect(d),a.selectionChanged.connect(d),e.toolbar.node.addEventListener("change",e=>{let t=e.target;if(!t.closest(".jp-Notebook-toolbarCellTypeDropdown"))return;let o=t.value,n=a.widgets.filter(e=>a.isSelectedOrActive(e));if("prompt"===o){e.stopPropagation(),e.preventDefault(),n.some(e=>"code"!==e.model.type)&&r.NotebookActions.changeCellType(a,"code");let t=new Set(n.map(e=>e.model.id));a.widgets.forEach(e=>{t.has(e.model.id)&&$(e,{type:"prompt"})}),a.activate(),d()}else"-"!==o&&n.forEach(e=>{if("prompt"===O(e).type){let t=O(e);delete t.type,L(e,t)}})},!0));let c=()=>{a.widgets.forEach(e=>{if("code"!==e.model.type&&"prompt"===O(e).type){let t=O(e);delete t.type,L(e,t)}let t="prompt"===O(e).type;if("code"===e.model.type&&e.editor&&t){let t=e.editor.model;if(!w.has(t)){w.add(t);let o=e.editor;o.host.addEventListener("keydown",t=>{var n;"prompt"!==O(e).type||"Enter"!==t.key||t.shiftKey||t.ctrlKey||t.altKey||t.metaKey||t.isComposing||(t.preventDefault(),t.stopPropagation(),null==(n=o.replaceSelection)||n.call(o,"\n"))},!0)}}e.node.classList.toggle("jp-ai-prompt",t),p.has(e.model)||(p.add(e.model),e.model.metadataChanged.connect(c))}),d()};c(),null==(t=a.model)||t.cells.changed.connect(c),null==(o=a.model)||o.metadataChanged.connect(c)};t.forEach(u),t.widgetAdded.connect((e,t)=>u(t))}}},646(e,t,o){var n=o(601),r=o.n(n),l=o(314),i=(o.n(l))()(r());i.push([e.id,`/* Prompt cells: accent bar + "AI" in the execution-count gutter. */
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

/* A prompt is prose, so do not render it in the code font. */
.jp-Notebook .jp-Cell.jp-ai-prompt .jp-InputArea-editor .cm-content {
  font-family: var(--jp-ui-font-family);
  font-size: var(--jp-ui-font-size1);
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
`,""]),o.d(t,{},{A:i})},314(e){e.exports=function(e){var t=[];return t.toString=function(){return this.map(function(t){var o="",n=void 0!==t[5];return t[4]&&(o+="@supports (".concat(t[4],") {")),t[2]&&(o+="@media ".concat(t[2]," {")),n&&(o+="@layer".concat(t[5].length>0?" ".concat(t[5]):""," {")),o+=e(t),n&&(o+="}"),t[2]&&(o+="}"),t[4]&&(o+="}"),o}).join("")},t.i=function(e,o,n,r,l){"string"==typeof e&&(e=[[null,e,void 0]]);var i={};if(n)for(var a=0;a<this.length;a++){var s=this[a][0];null!=s&&(i[s]=!0)}for(var d=0;d<e.length;d++){var c=[].concat(e[d]);n&&i[c[0]]||(void 0!==l&&(void 0===c[5]||(c[1]="@layer".concat(c[5].length>0?" ".concat(c[5]):""," {").concat(c[1],"}")),c[5]=l),o&&(c[2]&&(c[1]="@media ".concat(c[2]," {").concat(c[1],"}")),c[2]=o),r&&(c[4]?(c[1]="@supports (".concat(c[4],") {").concat(c[1],"}"),c[4]=r):c[4]="".concat(r)),t.push(c))}},t}},601(e){e.exports=function(e){return e[1]}},72(e){var t=[];function o(e){for(var o=-1,n=0;n<t.length;n++)if(t[n].identifier===e){o=n;break}return o}function n(e,n){for(var r={},l=[],i=0;i<e.length;i++){var a=e[i],s=n.base?a[0]+n.base:a[0],d=r[s]||0,c="".concat(s," ").concat(d);r[s]=d+1;var p=o(c),u={css:a[1],media:a[2],sourceMap:a[3],supports:a[4],layer:a[5]};if(-1!==p)t[p].references++,t[p].updater(u);else{var m=function(e,t){var o=t.domAPI(t);return o.update(e),function(t){t?(t.css!==e.css||t.media!==e.media||t.sourceMap!==e.sourceMap||t.supports!==e.supports||t.layer!==e.layer)&&o.update(e=t):o.remove()}}(u,n);n.byIndex=i,t.splice(i,0,{identifier:c,updater:m,references:1})}l.push(c)}return l}e.exports=function(e,r){var l=n(e=e||[],r=r||{});return function(e){e=e||[];for(var i=0;i<l.length;i++){var a=o(l[i]);t[a].references--}for(var s=n(e,r),d=0;d<l.length;d++){var c=o(l[d]);0===t[c].references&&(t[c].updater(),t.splice(c,1))}l=s}}},659(e){var t={};e.exports=function(e,o){var n=function(e){if(void 0===t[e]){var o=document.querySelector(e);if(window.HTMLIFrameElement&&o instanceof window.HTMLIFrameElement)try{o=o.contentDocument.head}catch(e){o=null}t[e]=o}return t[e]}(e);if(!n)throw Error("Couldn't find a style target. This probably means that the value for the 'insert' parameter is invalid.");n.appendChild(o)}},540(e){e.exports=function(e){var t=document.createElement("style");return e.setAttributes(t,e.attributes),e.insert(t,e.options),t}},56(e,t,o){e.exports=function(e){var t=o.nc;t&&e.setAttribute("nonce",t)}},825(e){e.exports=function(e){if("u"<typeof document)return{update:function(){},remove:function(){}};var t=e.insertStyleElement(e);return{update:function(o){var n,r,l;n="",o.supports&&(n+="@supports (".concat(o.supports,") {")),o.media&&(n+="@media ".concat(o.media," {")),(r=void 0!==o.layer)&&(n+="@layer".concat(o.layer.length>0?" ".concat(o.layer):""," {")),n+=o.css,r&&(n+="}"),o.media&&(n+="}"),o.supports&&(n+="}"),(l=o.sourceMap)&&"u">typeof btoa&&(n+="\n/*# sourceMappingURL=data:application/json;base64,".concat(btoa(unescape(encodeURIComponent(JSON.stringify(l))))," */")),e.styleTagTransform(n,t,e.options)},remove:function(){var e;null===(e=t).parentNode||e.parentNode.removeChild(e)}}}},113(e){e.exports=function(e,t){if(t.styleSheet)t.styleSheet.cssText=e;else{for(;t.firstChild;)t.removeChild(t.firstChild);t.appendChild(document.createTextNode(e))}}}}]);