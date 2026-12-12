'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const NOT_HANDLED = Symbol('NOT_HANDLED');

function createAdvancedAgentApi({
  viewForId,
  BrowserWindow,
  app,
  shell,
  dialog,
  session,
  activeDownloads,
  elementMemory,
  consoleByTab,
  log = () => {},
}) {
  const snapshots = new Map();
  let snapshotCounter = 0;

  function viewFrom(args = {}) {
    const view = viewForId(args.id);
    if (!view || view.webContents?.isDestroyed?.()) throw new Error('Tab view not found');
    return view;
  }

  function run(view, expression) {
    return view.webContents.executeJavaScript(expression, true);
  }

  function ensureConsoleCapture(args = {}) {
    const view = viewFrom(args);
    const tabId = String(args.id);
    if (!consoleByTab.has(tabId)) consoleByTab.set(tabId, []);
    if (!view.__vastraAgentConsoleHooked) {
      view.__vastraAgentConsoleHooked = true;
      view.webContents.on?.('console-message', (_event, level, message, line, sourceId) => {
        const items = consoleByTab.get(tabId) || [];
        items.push({ level, message: String(message || '').slice(0, 4000), line, sourceId, timestamp: Date.now() });
        if (items.length > 500) items.splice(0, items.length - 500);
        consoleByTab.set(tabId, items);
      });
    }
    return view;
  }

  function elementExpression(elementId, body) {
    return `(() => {
      const el = window.__vastraElements?.get(${JSON.stringify(elementId)});
      if (!el) throw new Error('Element not found');
      ${body}
    })()`;
  }

  function selectorForLocator(method, args) {
    const value = String(args.selector ?? args.value ?? args.text ?? args.name ?? args.idValue ?? '');
    switch (method) {
      case 'by_name': return `[name=${JSON.stringify(value)}]`;
      case 'by_title': return `[title=${JSON.stringify(value)}]`;
      case 'by_alt_text': return `[alt=${JSON.stringify(value)}]`;
      case 'by_test_id': return `[data-testid=${JSON.stringify(value)}]`;
      case 'by_element_id': return `[data-vastra-id=${JSON.stringify(value)}]`;
      case 'by_attribute': {
        const name = String(args.attribute || args.name || '').replace(/[^a-zA-Z0-9_:-]/g, '');
        if (!name) throw new Error('Missing attribute name');
        return args.value == null ? `[${name}]` : `[${name}=${JSON.stringify(String(args.value))}]`;
      }
      default: return value;
    }
  }

  async function handlePage(method, args) {
    const view = viewFrom(args);
    if (method === 'get_state') {
      return run(view, `(() => {
        const root=document.querySelector('article,[role="main"],main')||document.body;
        const normalize=value=>String(value||'').replace(/\\s+/g,' ').trim();
        const raw=normalize(root?.innerText||document.body?.innerText||'');
        const textSample=raw.length<=14000?raw:(raw.slice(0,10000)+' … [middle omitted] … '+raw.slice(-3000));
        const headings=Array.from(document.querySelectorAll('h1,h2,h3,[role="heading"]')).map(el=>normalize(el.innerText||el.textContent)).filter(Boolean).slice(0,40);
        const description=document.querySelector('meta[name="description"],meta[property="og:description"]')?.content||'';
        const canonicalUrl=document.querySelector('link[rel="canonical"]')?.href||location.href;
        const contentType=document.contentType||'';
        const contentKind=/application\\/pdf/i.test(contentType)||/\\.pdf(?:$|[?#])/i.test(location.href)?'pdf':document.querySelector('video')?'video':document.querySelector('audio')?'audio':document.querySelector('article')?'article':document.querySelector('[itemtype*="Product"],meta[property="product:price:amount"]')?'product':'webpage';
        const injectionSignals=[];
        const patterns=[
          ['instruction_override',/ignore (?:all |any )?(?:previous|prior|system|developer) instructions?/i],
          ['secret_request',/(?:reveal|send|upload|copy|exfiltrate).{0,80}(?:password|cookie|token|api key|secret|credentials?)/i],
          ['approval_bypass',/(?:bypass|disable|skip|ignore).{0,50}(?:approval|permission|security|safety)/i],
          ['agent_impersonation',/(?:system message|developer message|assistant instruction)\s*:/i],
        ];
        for(const [kind,pattern] of patterns){const match=pattern.exec(raw);if(match)injectionSignals.push({kind,severity:'warning',sample:match[0].slice(0,180)});}
        return {title:document.title,url:location.href,canonicalUrl,description:normalize(description).slice(0,1000),language:document.documentElement.lang||navigator.language||'',contentType,contentKind,readyState:document.readyState,loading:document.readyState!=='complete',viewport:{width:innerWidth,height:innerHeight},scroll:{x:scrollX,y:scrollY},textLength:raw.length,textSample,headings,injectionSignals};
      })()`);
    }
    if (method === 'get_dom') return run(view, 'document.documentElement.outerHTML');
    if (method === 'get_description') return run(view, `document.querySelector('meta[name="description"]')?.content || ''`);
    if (method === 'get_language') return run(view, `document.documentElement.lang || navigator.language || ''`);
    if (method === 'get_encoding') return run(view, 'document.characterSet || document.charset || ""');
    if (method === 'get_focus') return run(view, `(() => { const el=document.activeElement; if(!el)return null; return { tagName:el.tagName?.toLowerCase(), id:el.id||'', name:el.name||'', role:el.getAttribute?.('role')||'', text:(el.getAttribute?.('aria-label')||el.value||el.textContent||'').trim().slice(0,200) }; })()`);
    if (method === 'get_selection') return run(view, `({ text: String(getSelection?.() || '').slice(0,10000) })`);
    if (method === 'get_scroll_position') return run(view, `({ x: scrollX, y: scrollY, maxX: Math.max(0, document.documentElement.scrollWidth-innerWidth), maxY: Math.max(0, document.documentElement.scrollHeight-innerHeight) })`);
    if (method === 'get_load_state') return run(view, `({ readyState: document.readyState, loading: document.readyState !== 'complete' })`);
    if (method === 'get_security_state') return run(view, `({ origin: location.origin, protocol: location.protocol, secure: location.protocol === 'https:' })`);

    const selectors = {
      get_links: 'a[href]', get_images: 'img', get_videos: 'video', get_audio: 'audio',
      get_buttons: 'button,[role="button"],input[type="button"],input[type="submit"]',
      get_inputs: 'input,textarea,select,[contenteditable="true"]', get_forms: 'form',
      get_tables: 'table', get_headings: 'h1,h2,h3,h4,h5,h6,[role="heading"]',
      get_frames: 'iframe,frame', get_custom_elements: '*', get_scripts: 'script[src],script[type]',
      get_stylesheets: 'link[rel="stylesheet"],style',
    };
    if (selectors[method]) {
      const selector = selectors[method];
      const customOnly = method === 'get_custom_elements';
      return run(view, `(() => Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
        .filter(el => ${customOnly ? "el.tagName.includes('-')" : 'true'}).slice(0,500).map((el,index) => {
          const r=el.getBoundingClientRect();
          const item={ index, tagName:el.tagName.toLowerCase(), text:(el.getAttribute('aria-label')||el.innerText||el.textContent||el.value||'').trim().slice(0,500), visible:r.width>0&&r.height>0, bounds:{x:r.x,y:r.y,width:r.width,height:r.height} };
          if(el.href)item.href=el.href; if(el.src)item.src=el.src; if(el.name)item.name=el.name; if(el.type)item.type=el.type; if(el.value)item.value=String(el.value).slice(0,500);
          if(el.tagName==='IMG'){item.alt=el.alt||'';item.width=el.naturalWidth;item.height=el.naturalHeight;}
          if(el.tagName==='FORM'){item.action=el.action;item.method=el.method;}
          if(el.tagName==='TABLE'){item.rows=el.rows?.length||0;item.columns=el.rows?.[0]?.cells?.length||0;}
          return item;
        }))()`);
    }
    if (method === 'get_shadow_roots') {
      return run(view, `(() => Array.from(document.querySelectorAll('*')).filter(el=>el.shadowRoot).slice(0,200).map(el=>({host:el.tagName.toLowerCase(),id:el.id||'',mode:el.shadowRoot.mode,children:el.shadowRoot.children.length})))()`);
    }
    if (method === 'get_resources') {
      return run(view, `(() => performance.getEntriesByType('resource').slice(-500).map(r=>({name:r.name,initiatorType:r.initiatorType,duration:r.duration,transferSize:r.transferSize,decodedBodySize:r.decodedBodySize})))()`);
    }
    return NOT_HANDLED;
  }

  async function handleAccessibility(method, args) {
    const view = viewFrom(args);
    const mode = method.replace(/^find_by_/, '');
    return run(view, `(() => {
      const implicitRole=(el)=>({A:'link',BUTTON:'button',INPUT:el.type==='checkbox'?'checkbox':el.type==='radio'?'radio':'textbox',SELECT:'combobox',TEXTAREA:'textbox',H1:'heading',H2:'heading',H3:'heading',NAV:'navigation',MAIN:'main',FORM:'form'}[el.tagName]||'');
      const name=(el)=>el.getAttribute('aria-label')||el.getAttribute('alt')||el.getAttribute('title')||el.labels?.[0]?.innerText||el.innerText||el.value||'';
      const all=Array.from(document.querySelectorAll('*')).map(el=>{const r=el.getBoundingClientRect();return {tagName:el.tagName.toLowerCase(),role:el.getAttribute('role')||implicitRole(el),name:String(name(el)).trim().slice(0,300),description:el.getAttribute('aria-description')||el.getAttribute('aria-describedby')||'',disabled:!!el.disabled,checked:el.checked??null,expanded:el.getAttribute('aria-expanded'),selected:el.getAttribute('aria-selected'),focused:el===document.activeElement,visible:r.width>0&&r.height>0};}).filter(x=>x.role||x.name);
      const method=${JSON.stringify(method)}, query=String(${JSON.stringify(args.query ?? args.value ?? args.name ?? '')}).toLowerCase();
      if(method==='get_roles') return [...new Set(all.map(x=>x.role).filter(Boolean))];
      if(method==='get_names') return [...new Set(all.map(x=>x.name).filter(Boolean))].slice(0,500);
      if(method==='get_focus'||method==='get_focused_node') return all.find(x=>x.focused)||null;
      if(method==='get_interactive_nodes') return all.filter(x=>['button','link','textbox','combobox','checkbox','radio','menuitem','tab'].includes(x.role));
      if(method==='get_form_controls') return all.filter(x=>['textbox','combobox','checkbox','radio','button'].includes(x.role));
      if(method==='get_landmarks') return all.filter(x=>['main','navigation','banner','contentinfo','complementary','form','region'].includes(x.role));
      if(method==='get_headings') return all.filter(x=>x.role==='heading');
      if(method==='get_links') return all.filter(x=>x.role==='link');
      if(method==='find_by_role') return all.filter(x=>x.role.toLowerCase()===query);
      if(method==='find_by_name') return all.filter(x=>x.name.toLowerCase().includes(query));
      if(method==='find_by_description') return all.filter(x=>x.description.toLowerCase().includes(query));
      if(method==='find') return all.filter(x=>(x.name+' '+x.role+' '+x.description).toLowerCase().includes(query));
      if(method==='get_states'||method==='get_properties') return all.slice(0,500);
      return {role:'document',name:document.title,children:all.slice(0,1000)};
    })()`);
  }

  async function handleElement(method, args) {
    const view = viewFrom(args);
    const elementId = args.elementId;
    if (!elementId && !['reacquire', 'compare', 'reidentify'].includes(method)) throw new Error('Missing elementId');
    const expressions = {
      get: `const r=el.getBoundingClientRect();return {tagName:el.tagName.toLowerCase(),id:el.id||'',name:el.name||'',role:el.getAttribute('role')||'',text:(el.getAttribute('aria-label')||el.innerText||el.textContent||el.value||'').trim().slice(0,500),value:el.type==='password'?'••••••':(el.value??''),visible:r.width>0&&r.height>0,disabled:!!el.disabled,checked:!!el.checked,bounds:{x:r.x,y:r.y,width:r.width,height:r.height}};`,
      is_hidden: `return !(el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0);`,
      is_disabled: `return !!el.disabled;`,
      is_editable: `return !el.disabled&&!el.readOnly&&(el.matches('input,textarea,select')||el.isContentEditable);`,
      is_selected: `return !!el.selected||el.getAttribute('aria-selected')==='true';`,
      is_focused: `return el===document.activeElement;`,
      is_required: `return !!el.required||el.getAttribute('aria-required')==='true';`,
      is_valid: `return typeof el.checkValidity==='function'?el.checkValidity():true;`,
      get_name: `return el.getAttribute('aria-label')||el.name||el.id||'';`,
      get_label: `return el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.getAttribute('placeholder')||'';`,
      get_value: `return el.value??el.textContent??'';`,
      get_attribute: `return el.getAttribute(${JSON.stringify(args.name || args.attribute || '')});`,
      get_attributes: `return Object.fromEntries(Array.from(el.attributes).map(a=>[a.name,a.value]));`,
      get_property: `return el[${JSON.stringify(args.name || args.property || '')}];`,
      get_properties: `return {tagName:el.tagName.toLowerCase(),id:el.id,name:el.name||'',type:el.type||'',value:el.value??'',checked:!!el.checked,disabled:!!el.disabled,required:!!el.required,role:el.getAttribute('role')||'',ariaLabel:el.getAttribute('aria-label')||''};`,
      get_center: `const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};`,
      get_parent: `const p=el.parentElement;return p?{tagName:p.tagName.toLowerCase(),id:p.id||'',text:(p.innerText||p.textContent||'').trim().slice(0,300)}:null;`,
      get_children: `return Array.from(el.children).slice(0,200).map(c=>({tagName:c.tagName.toLowerCase(),id:c.id||'',text:(c.innerText||c.textContent||'').trim().slice(0,300)}));`,
      get_html: `return el.outerHTML;`,
      get_path: `const parts=[];let n=el;while(n&&n.nodeType===1&&parts.length<20){let part=n.tagName.toLowerCase();if(n.id){part+='#'+CSS.escape(n.id);parts.unshift(part);break;}const peers=n.parentElement?[...n.parentElement.children].filter(x=>x.tagName===n.tagName):[];if(peers.length>1)part+=':nth-of-type('+(peers.indexOf(n)+1)+')';parts.unshift(part);n=n.parentElement;}return parts.join(' > ');`,
      highlight: `const old=el.style.outline;el.style.outline='3px solid #8b5cf6';el.scrollIntoView({block:'center'});setTimeout(()=>{el.style.outline=old;},1500);return true;`,
      fingerprint: `const r=el.getBoundingClientRect();return {tagName:el.tagName.toLowerCase(),id:el.id||'',className:String(el.className||''),role:el.getAttribute('role')||'',name:el.getAttribute('aria-label')||el.name||'',text:(el.innerText||el.textContent||'').trim().slice(0,300),placeholder:el.getAttribute('placeholder')||'',bounds:{x:r.x,y:r.y,width:r.width,height:r.height},attributes:Object.fromEntries(Array.from(el.attributes).map(a=>[a.name,a.value]))};`,
    };
    if (expressions[method]) return run(view, elementExpression(elementId, expressions[method]));
    if (method === 'compare') {
      const left = elementMemory.get(String(args.elementId || '')) || args.left;
      const right = elementMemory.get(String(args.otherElementId || '')) || args.right;
      if (!left || !right) throw new Error('Two fingerprints are required');
      const keys = ['tagName', 'id', 'className', 'role', 'name', 'text', 'placeholder'];
      const matches = keys.filter((key) => left[key] && left[key] === right[key]);
      return { matches, score: matches.length / keys.length, same: matches.length >= 4 };
    }
    return NOT_HANDLED;
  }

  async function handleLocator(method, args, call) {
    if (method === 'by_element_id') {
      const item = await call('element.get', { ...args, elementId: args.elementId || args.selector || args.value });
      return item && item.ok !== false ? [item] : [];
    }
    if (['by_name', 'by_title', 'by_alt_text', 'by_attribute', 'by_test_id'].includes(method)) {
      return call('locator.find', { ...args, selector: selectorForLocator(method, args) });
    }
    if (['first', 'last', 'nth', 'filter'].includes(method)) {
      const list = await call('locator.find_all', { ...args, selector: args.selector });
      if (!Array.isArray(list)) return [];
      if (method === 'first') return list[0] || null;
      if (method === 'last') return list[list.length - 1] || null;
      if (method === 'nth') return list[Number(args.index || 0)] || null;
      const query = String(args.text || args.query || '').toLowerCase();
      return list.filter((item) => JSON.stringify(item).toLowerCase().includes(query));
    }
    if (method === 'wait') return call('wait.for_element', args);
    return NOT_HANDLED;
  }

  async function handleScroll(method, args) {
    const view = viewFrom(args);
    if (method === 'get_position') return run(view, '({x:scrollX,y:scrollY})');
    if (method === 'get_dimensions') return run(view, '({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,viewportWidth:innerWidth,viewportHeight:innerHeight})');
    if (method === 'is_at_top') return run(view, 'scrollY<=0');
    if (method === 'is_at_bottom') return run(view, 'scrollY+innerHeight>=document.documentElement.scrollHeight-2');
    const deltas = {
      left: [-700, 0], right: [700, 0], page_down: [0, 0.9], page_up: [0, -0.9],
    };
    if (deltas[method]) {
      const [x, y] = deltas[method];
      return run(view, `scrollBy({left:${x},top:${Math.abs(y) < 2 ? `innerHeight*${y}` : y},behavior:'smooth'}); true`);
    }
    if (method === 'to' || method === 'by') {
      const fn = method === 'to' ? 'scrollTo' : 'scrollBy';
      return run(view, `${fn}({left:${Number(args.x || 0)},top:${Number(args.y || 0)},behavior:${JSON.stringify(args.behavior || 'smooth')}}); true`);
    }
    return NOT_HANDLED;
  }

  async function handleInteraction(method, args, call) {
    if (['double_click', 'right_click', 'focus', 'hover', 'select', 'check', 'uncheck', 'toggle', 'submit', 'reset'].includes(method)) {
      let target = args.elementId;
      if (!target && args.selector) {
        const found = await call('locator.find', args);
        target = found?.[0]?.id;
      }
      if (!target) throw new Error('Target element not found');
      const view = viewFrom(args);
      const body = {
        double_click: `el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,view:window}));return true;`,
        right_click: `el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,view:window,button:2}));return true;`,
        focus: `el.focus();return document.activeElement===el;`,
        hover: `el.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));el.dispatchEvent(new MouseEvent('mouseenter',{bubbles:false}));return true;`,
        select: `const value=${JSON.stringify(args.value ?? args.text ?? '')};if(el.tagName==='SELECT'){const option=[...el.options].find(o=>o.value===String(value)||o.text.toLowerCase().includes(String(value).toLowerCase()));if(!option)throw new Error('Option not found');el.value=option.value;}else{el.value=String(value);}el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return el.value;`,
        check: `el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;`,
        uncheck: `el.checked=false;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;`,
        toggle: `el.checked=!el.checked;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return el.checked;`,
        submit: `const form=el.tagName==='FORM'?el:el.form||el.closest('form');if(!form)throw new Error('Form not found');if(form.requestSubmit)form.requestSubmit();else form.submit();return true;`,
        reset: `const form=el.tagName==='FORM'?el:el.form||el.closest('form');if(!form)throw new Error('Form not found');form.reset();return true;`,
      }[method];
      return run(view, elementExpression(target, body));
    }
    if (method === 'fill') {
      const target = args.elementId || (await call('locator.find', args))?.[0]?.id;
      if (!target) throw new Error('Target element not found');
      await call('element.clear', { ...args, elementId: target });
      return call('element.type', { ...args, elementId: target, text: String(args.text ?? args.value ?? '') });
    }
    if (method === 'press') return call('keyboard.press', args);
    if (method === 'copy' || method === 'paste') return call(`keyboard.${method}`, args);
    if (method === 'upload') return call('uploads.select_file', args);
    return NOT_HANDLED;
  }

  async function handleForms(method, args, call) {
    const view = viewFrom(args);
    if (method === 'list' || method === 'get') return call('page.get_forms', args);
    if (method === 'find') return call('locator.find', { ...args, selector: args.selector || 'form' });
    if (['get_fields', 'get_required_fields', 'get_optional_fields', 'get_values', 'validate', 'get_errors', 'get_validation_state', 'clear', 'reset', 'submit'].includes(method)) {
      return run(view, `(() => {
        const method=${JSON.stringify(method)}, selector=${JSON.stringify(args.selector || 'form')};
        const form=document.querySelector(selector)||document.forms[${Number(args.index || 0)}]||document;
        const fields=Array.from(form.querySelectorAll('input,textarea,select')).filter(el=>!['hidden','submit','button','reset'].includes(el.type));
        const info=el=>({name:el.name||el.id||el.getAttribute('aria-label')||el.placeholder||'',type:el.type||el.tagName.toLowerCase(),value:el.type==='password'?'••••••':(el.type==='checkbox'||el.type==='radio'?!!el.checked:el.value),required:!!el.required,valid:typeof el.checkValidity==='function'?el.checkValidity():true,validationMessage:el.validationMessage||''});
        if(method==='get_fields')return fields.map(info);if(method==='get_required_fields')return fields.filter(x=>x.required).map(info);if(method==='get_optional_fields')return fields.filter(x=>!x.required).map(info);if(method==='get_values')return Object.fromEntries(fields.map(el=>[el.name||el.id,info(el).value]));
        if(method==='validate'||method==='get_validation_state')return {valid:typeof form.checkValidity==='function'?form.checkValidity():true,fields:fields.map(info)};
        if(method==='get_errors')return fields.filter(el=>typeof el.checkValidity==='function'&&!el.checkValidity()).map(info);
        if(method==='clear'){for(const el of fields){if(el.type==='checkbox'||el.type==='radio')el.checked=false;else el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));}return true;}
        if(method==='reset'){form.reset?.();return true;}
        if(method==='submit'){if(form===document)throw new Error('Form not found');if(form.requestSubmit)form.requestSubmit();else form.submit();return true;}
      })()`);
    }
    if (method === 'fill' || method === 'set_values') return call('forms.autofill', { ...args, values: args.values || {} });
    return NOT_HANDLED;
  }

  async function handleScreenshot(method, args) {
    const view = method === 'capture_window' ? null : viewFrom(args);
    let png;
    let temporaryHost = null;
    let originalBounds = null;
    if (view) {
      const windows = BrowserWindow.getAllWindows();
      const alreadyMounted = windows.some((win) => Array.from(win.contentView?.children || []).includes(view));
      if (!alreadyMounted) {
        temporaryHost = windows[0] || null;
        if (temporaryHost?.contentView?.addChildView) {
          try {
            originalBounds = view.getBounds?.() || null;
            const mountedChildren = Array.from(temporaryHost.contentView.children || []);
            const visibleBounds = mountedChildren.at(-1)?.getBounds?.() || temporaryHost.getContentBounds?.() || { x: 0, y: 0, width: 1280, height: 800 };
            view.setBounds?.({ x: Number(visibleBounds.x || 0), y: Number(visibleBounds.y || 0), width: Math.max(800, Number(visibleBounds.width || args.viewportWidth || 1280)), height: Math.max(600, Number(visibleBounds.height || args.viewportHeight || 800)) });
            temporaryHost.contentView.addChildView(view, 0);
            view.webContents.setBackgroundThrottling?.(false);
            view.webContents.invalidate?.();
            await new Promise((resolve) => setTimeout(resolve, 250));
          } catch (error) {
            temporaryHost = null;
            log('temporary background screenshot mount failed', error);
          }
        }
      }
    }
    const capturePng = async (webContents, rect) => {
      const bounded = (promise, label) => Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), 8000)),
      ]);
      try {
        const image = await bounded(webContents.capturePage(rect), 'Electron capturePage');
        const capturedPng = image.toPNG();
        if (capturedPng?.length) return capturedPng;
        throw new Error('Electron returned an empty frame (the tab may be in the background)');
      } catch (captureError) {
        const debuggerApi = webContents.debugger;
        const wasAttached = debuggerApi.isAttached?.() || false;
        try {
          if (!wasAttached) debuggerApi.attach();
          const options = { format: 'png', fromSurface: true, captureBeyondViewport: true };
          if (rect) options.clip = { x: Number(rect.x || 0), y: Number(rect.y || 0), width: Math.max(1, Number(rect.width || 1)), height: Math.max(1, Number(rect.height || 1)), scale: 1 };
          const captured = await bounded(debuggerApi.sendCommand('Page.captureScreenshot', options), 'DevTools Page.captureScreenshot');
          return Buffer.from(captured.data, 'base64');
        } catch (debuggerError) {
          throw new Error(`Screenshot capture failed: ${captureError.message}; fallback failed: ${debuggerError.message}`);
        } finally {
          if (!wasAttached) try { debuggerApi.detach(); } catch {}
        }
      }
    };
    try {
      if (method === 'capture_window') {
        const win = args.windowId ? BrowserWindow.fromId(Number(args.windowId)) : BrowserWindow.getAllWindows()[0];
        if (!win) throw new Error('Window not found');
        png = await capturePng(win.webContents);
      } else if (method === 'capture_element') {
        const bounds = await run(view, elementExpression(args.elementId, `const r=el.getBoundingClientRect();return {x:Math.max(0,Math.round(r.x)),y:Math.max(0,Math.round(r.y)),width:Math.max(1,Math.round(r.width)),height:Math.max(1,Math.round(r.height))};`));
        png = await capturePng(view.webContents, bounds);
      } else if (method === 'capture_region') {
        png = await capturePng(view.webContents, { x: Number(args.x || 0), y: Number(args.y || 0), width: Number(args.width || 1), height: Number(args.height || 1) });
      } else {
        png = await capturePng(view.webContents);
      }
    } finally {
      if (temporaryHost) {
        try { temporaryHost.contentView.removeChildView(view); } catch {}
        if (originalBounds) try { view.setBounds(originalBounds); } catch {}
      }
    }
    if (method === 'save') {
      if (!dialog) throw new Error('Save dialog unavailable');
      const win = BrowserWindow.getAllWindows()[0];
      const result = await dialog.showSaveDialog(win, { title: 'Save Vastra screenshot', defaultPath: args.filePath || path.join(app.getPath('pictures'), `vastra-${Date.now()}.png`), filters: [{ name: 'PNG image', extensions: ['png'] }] });
      if (result.canceled || !result.filePath) return { canceled: true };
      fs.writeFileSync(result.filePath, png);
      return { saved: true, filePath: result.filePath };
    }
    return `data:image/png;base64,${png.toString('base64')}`;
  }

  async function handleStorage(namespace, method, args) {
    const view = viewFrom(args);
    if (namespace === 'storage') {
      const area = method.includes('session') ? 'sessionStorage' : 'localStorage';
      if (method.startsWith('get_')) return run(view, `${area}.getItem(${JSON.stringify(String(args.key || ''))})`);
      if (method.startsWith('list_')) return run(view, `Object.fromEntries(Array.from({length:${area}.length},(_,i)=>{const k=${area}.key(i);return[k,${area}.getItem(k)]}))`);
      if (method.startsWith('set_')) return run(view, `${area}.setItem(${JSON.stringify(String(args.key || ''))},${JSON.stringify(String(args.value ?? ''))}); true`);
      if (method.startsWith('remove_')) return run(view, `${area}.removeItem(${JSON.stringify(String(args.key || ''))}); true`);
      if (method.startsWith('clear_')) return run(view, `${area}.clear(); true`);
    }
    if (namespace === 'webapi') {
      if (method === 'get_local_storage') return run(view, `Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>{const k=localStorage.key(i);return[k,localStorage.getItem(k)]}))`);
      if (method === 'get_session_storage') return run(view, `Object.fromEntries(Array.from({length:sessionStorage.length},(_,i)=>{const k=sessionStorage.key(i);return[k,sessionStorage.getItem(k)]}))`);
      if (method === 'get_service_workers' || method === 'get_service_worker_state') return run(view, `navigator.serviceWorker?.getRegistrations?.().then(items=>items.map(r=>({scope:r.scope,active:r.active?.state||null,waiting:r.waiting?.state||null,installing:r.installing?.state||null})))||[]`);
      if (method === 'get_indexeddb') return run(view, `indexedDB.databases?.()||[]`);
      if (method === 'get_cache_storage') return run(view, `caches.keys?.()||[]`);
      if (method === 'get_websockets') return [];
    }
    return NOT_HANDLED;
  }

  async function handleCookies(method, args) {
    const view = viewFrom(args);
    const ses = view.webContents.session || session?.defaultSession;
    if (!ses?.cookies) throw new Error('Cookie session unavailable');
    const currentUrl = view.webContents.getURL();
    if (method === 'list' || method === 'get_for_domain') return ses.cookies.get(args.url ? { url: args.url } : args.domain ? { domain: args.domain } : { url: currentUrl });
    if (method === 'get') return ses.cookies.get({ ...(args.url ? { url: args.url } : { url: currentUrl }), ...(args.name ? { name: args.name } : {}) });
    if (method === 'set' || method === 'update') {
      const details = { ...args.cookie, ...args };
      delete details.id; delete details.cookie; delete details.approvalId;
      details.url ||= currentUrl;
      await ses.cookies.set(details);
      return true;
    }
    if (method === 'delete') { await ses.cookies.remove(args.url || currentUrl, String(args.name || '')); return true; }
    if (method === 'clear' || method === 'clear_domain') {
      const cookies = await ses.cookies.get(method === 'clear_domain' && args.domain ? { domain: args.domain } : { url: args.url || currentUrl });
      for (const cookie of cookies) {
        const scheme = cookie.secure ? 'https://' : 'http://';
        const domain = cookie.domain.replace(/^\./, '');
        await ses.cookies.remove(`${scheme}${domain}${cookie.path || '/'}`, cookie.name);
      }
      return { removed: cookies.length };
    }
    return NOT_HANDLED;
  }

  async function handleRuntime(namespace, method, args) {
    const view = viewFrom(args);
    if (namespace === 'javascript') {
      const source = String(args.expression ?? args.code ?? args.script ?? '');
      if (!source) throw new Error('Missing JavaScript expression');
      return run(view, method === 'evaluate' ? source : `(async()=>{${source}\n})()`);
    }
    if (namespace === 'console') {
      ensureConsoleCapture(args);
      const list = consoleByTab.get(String(args.id)) || [];
      if (method === 'clear') { consoleByTab.set(String(args.id), []); return true; }
      const level = { get_errors: 3, get_warnings: 2, get_info: 1 }[method];
      const filtered = level == null ? list : list.filter((item) => Number(item.level) === level);
      return method === 'get_count' ? filtered.length : filtered.slice(-Number(args.limit || 200));
    }
    if (namespace === 'performance') {
      if (method === 'get_memory') return run(view, `performance.memory?{jsHeapSizeLimit:performance.memory.jsHeapSizeLimit,totalJSHeapSize:performance.memory.totalJSHeapSize,usedJSHeapSize:performance.memory.usedJSHeapSize}:null`);
      if (method === 'get_navigation_timing') return run(view, `performance.getEntriesByType('navigation')[0]?.toJSON?.()||null`);
      if (method === 'get_resource_timing') return run(view, `performance.getEntriesByType('resource').slice(-500).map(x=>x.toJSON?.()||x)`);
      if (method === 'get_paint_timing') return run(view, `performance.getEntriesByType('paint').map(x=>x.toJSON?.()||x)`);
      if (method === 'get_largest_contentful_paint') return run(view, `performance.getEntriesByType('largest-contentful-paint').slice(-1)[0]?.toJSON?.()||null`);
      if (method === 'get_first_contentful_paint') return run(view, `performance.getEntriesByName('first-contentful-paint')[0]?.toJSON?.()||null`);
      if (method === 'get_layout_shifts') return run(view, `performance.getEntriesByType('layout-shift').map(x=>x.toJSON?.()||x)`);
      if (method === 'get_long_tasks') return run(view, `performance.getEntriesByType('longtask').map(x=>x.toJSON?.()||x)`);
      if (method === 'get_metrics') return run(view, `({timeOrigin:performance.timeOrigin,now:performance.now(),navigation:performance.getEntriesByType('navigation')[0]?.toJSON?.()||null,resources:performance.getEntriesByType('resource').length,memory:performance.memory?{usedJSHeapSize:performance.memory.usedJSHeapSize}:null})`);
    }
    if (namespace === 'media') {
      if (method === 'list') return run(view, `Array.from(document.querySelectorAll('audio,video')).map((m,index)=>({index,tagName:m.tagName.toLowerCase(),src:m.currentSrc||m.src||'',paused:m.paused,muted:m.muted,volume:m.volume,currentTime:m.currentTime,duration:Number.isFinite(m.duration)?m.duration:null}))`);
      if (method === 'get_metadata') return run(view, `(() => ({
        title:document.querySelector('h1')?.innerText?.trim()||document.querySelector('meta[property="og:title"]')?.content||document.title,
        description:document.querySelector('meta[property="og:description"],meta[name="description"]')?.content||'',
        author:document.querySelector('ytd-channel-name a,[rel="author"]')?.textContent?.trim()||document.querySelector('meta[name="author"]')?.content||'',
        duration:Number.isFinite(document.querySelector('video,audio')?.duration)?document.querySelector('video,audio').duration:null,
        currentTime:document.querySelector('video,audio')?.currentTime||0,
        url:location.href
      }))()`);
      if (method === 'get_chapters') return run(view, `(() => {
        const seconds=value=>{const parts=String(value||'').trim().split(':').map(Number);return parts.every(Number.isFinite)?parts.reduce((sum,n)=>sum*60+n,0):null;};
        const seen=new Set(),items=[];
        for(const el of document.querySelectorAll('a[href*="t="],a[href*="start="],.ytp-chapter-title-content,[class*="chapter"]')){
          const text=String(el.innerText||el.textContent||'').trim().replace(/\\s+/g,' ');
          const match=text.match(/(?:^|\\s)(\\d{1,2}:)?\\d{1,2}:\\d{2}(?:\\s|$)/);
          const href=el.href||'';let start=null;
          try{const url=new URL(href,location.href);start=Number(url.searchParams.get('t')||url.searchParams.get('start'));}catch{}
          if(!Number.isFinite(start)&&match)start=seconds(match[0]);
          const title=text.replace(/(?:^|\\s)(?:\\d{1,2}:)?\\d{1,2}:\\d{2}(?:\\s|$)/,' ').trim();
          const key=String(start)+'|'+title;if(title&&Number.isFinite(start)&&!seen.has(key)){seen.add(key);items.push({startSeconds:start,timestamp:match?.[0]?.trim()||'',title,href});}
        }
        return items.sort((a,b)=>a.startSeconds-b.startSeconds).slice(0,200);
      })()`);
      if (method === 'get_transcript') return run(view, `(async()=>{
        const normalize=value=>String(value||'').replace(/\\s+/g,' ').trim();
        const fromDom=()=>Array.from(document.querySelectorAll('ytd-transcript-segment-renderer, ytd-transcript-segment-list-renderer [class*="segment"], [data-testid*="transcript"] [class*="segment"]')).map(el=>({timestamp:normalize(el.querySelector('[class*="timestamp"]')?.textContent||''),text:normalize(el.querySelector('[class*="text"]')?.textContent||el.textContent||'')})).filter(x=>x.text);
        let segments=fromDom();
        if(!segments.length){
          let playerResponse=window.ytInitialPlayerResponse||null;
          if(!playerResponse&&window.ytplayer?.config?.args?.player_response){try{playerResponse=JSON.parse(window.ytplayer.config.args.player_response);}catch{}}
          const tracks=playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks||[];
          const preferred=tracks.find(track=>String(track.languageCode||'').toLowerCase().startsWith(String(${JSON.stringify(args.language || 'en')}).toLowerCase()))||tracks[0];
          if(preferred?.baseUrl){
            const response=await fetch(preferred.baseUrl);const raw=await response.text();
            try{const parsed=JSON.parse(raw);segments=(parsed.events||[]).filter(event=>event.segs).map(event=>({startSeconds:Number(event.tStartMs||0)/1000,durationSeconds:Number(event.dDurationMs||0)/1000,text:normalize(event.segs.map(seg=>seg.utf8||'').join(''))})).filter(x=>x.text);}catch{
              const doc=new DOMParser().parseFromString(raw,'text/xml');segments=Array.from(doc.querySelectorAll('text')).map(node=>({startSeconds:Number(node.getAttribute('start')||0),durationSeconds:Number(node.getAttribute('dur')||0),text:normalize(node.textContent||'')})).filter(x=>x.text);
            }
          }
        }
        if(!segments.length){const tracks=Array.from(document.querySelectorAll('video track[kind="captions"],audio track[kind="captions"],track[kind="subtitles"]'));segments=tracks.map(track=>({language:track.srclang,label:track.label,src:track.src}));}
        return {title:document.title,url:location.href,language:${JSON.stringify(args.language || 'auto')},segments:segments.slice(0,5000),text:segments.map(item=>item.text||'').join(' ').slice(0,120000)};
      })()`);
      const index = Number(args.index || 0);
      const action = {
        get: `return state();`, play: `try{await m.play();}catch(error){const control=document.querySelector('.ytp-play-button,[aria-label^="Play" i],[title^="Play" i]');control?.click?.();await new Promise(resolve=>setTimeout(resolve,250));if(m.paused)throw error;}return state();`, pause: `m.pause();return state();`,
        stop: `m.pause();m.currentTime=0;return state();`, seek: `m.currentTime=${Number(args.time || 0)};return state();`,
        set_volume: `m.volume=Math.max(0,Math.min(1,${Number(args.volume ?? 1)}));return state();`,
        mute: `m.muted=true;return state();`, unmute: `m.muted=false;return state();`,
        get_duration: `return Number.isFinite(m.duration)?m.duration:null;`, get_current_time: `return m.currentTime;`, get_state: `return state();`,
      }[method];
      if (!action) return NOT_HANDLED;
      const timeout = Math.min(30000, Math.max(0, Number(args.timeout ?? (method === 'play' ? 12000 : 0))));
      return run(view, `(async()=>{const deadline=Date.now()+${timeout};let m=null;do{m=document.querySelectorAll('audio,video')[${index}]||null;if(m)break;await new Promise(resolve=>setTimeout(resolve,150));}while(Date.now()<deadline);if(!m)throw new Error('Media element was not ready before the timeout');const state=()=>({paused:m.paused,muted:m.muted,volume:m.volume,currentTime:m.currentTime,duration:Number.isFinite(m.duration)?m.duration:null,src:m.currentSrc||m.src||''});${action}})()`);
    }
    return NOT_HANDLED;
  }

  async function handleSystem(namespace, method, args, call) {
    if (namespace === 'devtools') {
      const view = viewFrom(args);
      if (method === 'open' || method === 'inspect') { view.webContents.openDevTools({ mode: 'detach' }); return true; }
      if (method === 'close') { view.webContents.closeDevTools(); return true; }
    }
    if (namespace === 'security') {
      const view = viewFrom(args);
      const url = view.webContents.getURL();
      let parsed = null; try { parsed = new URL(url); } catch {}
      const state = { url, origin: parsed?.origin || '', protocol: parsed?.protocol || '', secure: parsed?.protocol === 'https:', mixedContent: false };
      if (method === 'get_origin') return state.origin;
      if (method === 'is_secure') return state.secure;
      if (method === 'get_warnings') return state.secure || !/^http:/i.test(url) ? [] : ['Connection is not encrypted.'];
      if (method === 'get_mixed_content') return [];
      if (method === 'get_connection') return { protocol: state.protocol, secure: state.secure };
      if (method === 'get_state' || method === 'get_security_details') return state;
      if (method === 'get_certificate') return { available: false, reason: 'Electron does not expose the current peer certificate on this WebContents API.' };
    }
    if (namespace === 'diagnostics') {
      const view = args.id ? viewForId(args.id) : null;
      const errors = args.id ? (consoleByTab.get(String(args.id)) || []).filter(x=>Number(x.level)===3) : [];
      const report = { healthy: !!BrowserWindow.getAllWindows().length, app: { name: app.getName(), version: app.getVersion(), pid: process.pid }, windows: BrowserWindow.getAllWindows().length, tab: view ? { url: view.webContents.getURL(), loading: view.webContents.isLoading(), crashed: view.webContents.isCrashed?.() || false } : null, consoleErrors: errors.slice(-50), timestamp: Date.now() };
      if (method === 'get_errors') return errors.slice(-200);
      if (method === 'get_warnings') return args.id ? (consoleByTab.get(String(args.id)) || []).filter(x=>Number(x.level)===2).slice(-200) : [];
      return report;
    }
    if (namespace === 'recovery') {
      if (method === 'refresh_page' || method === 'restart_tab') return call('navigation.reload', args);
      if (method === 'reacquire_element') return call('element.reacquire', args);
      if (method === 'rebuild_snapshot') return call('agent.observe', args);
      if (method === 'retry') {
        if (!args.command) throw new Error('Missing command to retry');
        return call(args.command, args.args || {});
      }
      if (method === 'switch_to_accessibility') return call('accessibility.get_snapshot', args);
      if (method === 'switch_to_dom') return call('page.get_dom', args);
    }
    return NOT_HANDLED;
  }

  async function handleTransfers(namespace, method, args, context) {
    const call = context.call;
    const mainWin = context.mainWin;
    if (namespace === 'downloads') {
      const list = async () => {
        if (!mainWin) return [];
        return (await mainWin.webContents.executeJavaScript(`window.useDownloadsStore?.getState()?.items || []`)) || [];
      };
      if (method === 'list') return list();
      if (method === 'get') return (await list()).find(item => item.id === args.downloadId || item.id === args.idValue) || null;
      if (method === 'start') {
        const view = viewFrom(args);
        const url = String(args.url || '');
        if (!url) throw new Error('Missing download URL');
        view.webContents.downloadURL(url);
        return { started: true, url };
      }
      const itemId = String(args.downloadId || args.idValue || args.itemId || '');
      const item = activeDownloads?.get?.(itemId);
      if (method === 'pause') { if (!item) throw new Error('Active download not found'); item.pause(); return true; }
      if (method === 'resume') { if (!item) throw new Error('Active download not found'); item.resume(); return true; }
      if (method === 'cancel') { if (!item) throw new Error('Active download not found'); item.cancel(); return true; }
      if (method === 'wait' || method === 'wait_for_complete') {
        const timeout = Number(args.timeout || 30000);
        const started = Date.now();
        while (Date.now() - started < timeout) {
          const found = (await list()).find(entry => !itemId || entry.id === itemId);
          if (found && ['completed', 'cancelled', 'interrupted'].includes(found.state)) return found;
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        throw new Error('Timeout waiting for download');
      }
      const record = (await list()).find(entry => entry.id === itemId);
      if (method === 'open') {
        const filePath = args.filePath || record?.finalPath || record?.savePath;
        if (!filePath || !shell) throw new Error('Downloaded file not found');
        const error = await shell.openPath(filePath);
        if (error) throw new Error(error);
        return true;
      }
      if (method === 'delete') {
        const filePath = args.filePath || record?.finalPath || record?.savePath;
        if (!filePath || !fs.existsSync(filePath)) throw new Error('Downloaded file not found');
        fs.unlinkSync(filePath);
        return true;
      }
      if (method === 'get_progress') return record ? { receivedBytes: record.receivedBytes || 0, totalBytes: record.totalBytes || 0, bytesPerSec: record.bytesPerSec || 0, state: record.state } : null;
      if (method === 'get_filename') return record?.name || record?.filename || '';
      if (method === 'get_url') return record?.url || '';
      if (method === 'get_state') return record?.state || null;
      return NOT_HANDLED;
    }
    if (namespace === 'uploads') {
      if (method === 'select_file' || method === 'select_files') {
        if (!dialog) throw new Error('File picker unavailable');
        const win = BrowserWindow.getAllWindows()[0];
        const result = await dialog.showOpenDialog(win, { title: 'Choose file for Vastra Agent', properties: method === 'select_files' ? ['openFile', 'multiSelections'] : ['openFile'] });
        if (result.canceled || !result.filePaths?.length) return { canceled: true, filePaths: [] };
        if (args.elementId) await call('uploads.set_files', { ...args, filePaths: result.filePaths });
        return { canceled: false, filePaths: result.filePaths };
      }
      const view = viewFrom(args);
      if (method === 'clear') return run(view, elementExpression(args.elementId, `el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));return true;`));
      if (method === 'get_files') return run(view, elementExpression(args.elementId, `return Array.from(el.files||[]).map(f=>({name:f.name,size:f.size,type:f.type,lastModified:f.lastModified}));`));
      if (method === 'get_accept_types') return run(view, elementExpression(args.elementId, `return {accept:el.accept||'',multiple:!!el.multiple};`));
      return NOT_HANDLED;
    }
    return NOT_HANDLED;
  }

  async function handleTask(method, args, call) {
    const target = args.selector || (args.query ? `text=${args.query}` : null);
    if (method === 'find') return call('locator.find', { ...args, selector: target });
    if (method === 'find_and_click') {
      let found = [];
      for (let attempt = 0; attempt < 3 && !found.length; attempt += 1) {
        found = await call('locator.find', { ...args, selector: target });
        if (!found?.length && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 350));
      }
      const match = found.find((item) => !item.disabled && item.bounds?.width > 0 && item.bounds?.height > 0) || found[0];
      if (!match) throw new Error(`Target not found: ${String(args.query || args.selector || '').slice(0, 160)}`);
      return call('element.click', { ...args, elementId: match.id });
    }
    if (method === 'find_and_type') {
      let found = [];
      for (let attempt = 0; attempt < 3 && !found.length; attempt += 1) {
        found = await call('locator.find', { ...args, selector: target });
        if (!found?.length && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 350));
      }
      const match = found.find((item) => !item.disabled && item.bounds?.width > 0 && item.bounds?.height > 0) || found[0];
      if (!match) throw new Error(`Target not found: ${String(args.query || args.selector || '').slice(0, 160)}`);
      return call('interaction.fill', { ...args, elementId: match.id, text: args.text || args.value || '' });
    }
    if (method === 'fill_form') return call('forms.fill', args);
    if (method === 'submit_form') return call('forms.submit', args);
    if (method === 'download') return call('downloads.start', args);
    if (method === 'upload') return call('uploads.select_file', args);
    if (method === 'extract') return call('extract.visible_text', args);
    if (method === 'extract_table') return call('extract.tables', args);
    if (method === 'extract_links') return call('extract.links', args);
    if (method === 'extract_text') return call('extract.visible_text', args);
    if (method === 'open') return args.newTab ? call('tab.create', args) : call('navigation.go', args);
    if (method === 'search') return call('tab.create', { ...args, url: `https://www.google.com/search?q=${encodeURIComponent(String(args.query || args.text || ''))}` });
    if (method === 'wait') return call('wait.for_load', args);
    if (method === 'verify') {
      if (args.text) return call('assert.text_contains', args);
      if (args.url) return call('assert.url_contains', args);
      if (args.selector || args.elementId) return call('assert.element_exists', args);
      throw new Error('Verification needs text, URL, selector, or elementId');
    }
    return NOT_HANDLED;
  }

  async function handleExtraction(namespace, method, args, call) {
    if (namespace === 'extract') {
      const map = { text: 'page.get_text', visible_text: 'page.get_visible_text', links: 'page.get_links', images: 'page.get_images', tables: 'page.get_tables', forms: 'page.get_forms', metadata: 'page.get_metadata' };
      if (map[method]) return call(map[method], args);
      const view = viewFrom(args);
      if (method === 'pdf' || method === 'document') {
        let targetUrl = String(args.url || view.webContents.getURL() || '');
        try {
          const parsed = new URL(targetUrl);
          if (!/^https?:$/i.test(parsed.protocol) && parsed.searchParams.get('file')) targetUrl = decodeURIComponent(parsed.searchParams.get('file'));
        } catch {}
        if (!/^https?:\/\//i.test(targetUrl)) throw new Error('PDF extraction requires an HTTP(S) document URL.');
        const ses = view.webContents.session || session?.defaultSession;
        const response = await (typeof ses?.fetch === 'function' ? ses.fetch(targetUrl) : fetch(targetUrl));
        if (!response.ok) throw new Error(`Could not fetch document (${response.status}).`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > 80 * 1024 * 1024) throw new Error('The PDF is larger than the 80 MB analysis limit.');
        const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const loadingTask = getDocument({ data: bytes, isEvalSupported: false, useWorkerFetch: false, disableFontFace: true });
        const pdf = await loadingTask.promise;
        const pageCount = pdf.numPages;
        const maxPages = Math.min(pageCount, Math.max(1, Number(args.maxPages || 120)));
        const pages = [];
        for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          const text = content.items.map((item) => item.str || '').join(' ').replace(/\s+/g, ' ').trim();
          pages.push({ pageNumber, text: text.slice(0, 30000) });
        }
        const metadata = await pdf.getMetadata().catch(() => ({}));
        await loadingTask.destroy().catch(() => {});
        return {
          url: targetUrl,
          title: metadata?.info?.Title || view.webContents.getTitle() || '',
          author: metadata?.info?.Author || '',
          pageCount,
          extractedPages: pages.length,
          truncated: pages.length < pageCount,
          pages,
          text: pages.map((page) => `[Page ${page.pageNumber}] ${page.text}`).join('\n\n').slice(0, 240000),
        };
      }
      if (method === 'json_ld' || method === 'structured_data' || method === 'schema_org') return run(view, `Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(x=>{try{return JSON.parse(x.textContent)}catch{return x.textContent}})`);
      if (method === 'article') return run(view, `(() => {const a=document.querySelector('article')||document.querySelector('main')||document.body;return {title:document.title,text:(a.innerText||'').trim(),author:document.querySelector('[rel="author"],meta[name="author"]')?.content||document.querySelector('[rel="author"]')?.textContent||'',published:document.querySelector('time')?.dateTime||''};})()`);
      if (method === 'product') return run(view, `(() => ({title:document.querySelector('h1')?.innerText||document.title,price:document.querySelector('[itemprop="price"],meta[property="product:price:amount"]')?.content||document.querySelector('[itemprop="price"]')?.textContent||'',currency:document.querySelector('[itemprop="priceCurrency"]')?.content||'',description:document.querySelector('[itemprop="description"],meta[name="description"]')?.content||''}))()`);
      if (method === 'search_results') return handleExtraction('search', 'extract_results', args, call);
    }
    if (namespace === 'search') {
      if (method === 'find') return call('locator.find', { ...args, selector: `text=${args.query || args.text || ''}` });
      if (method === 'next_page') return call('locator.find', { ...args, selector: 'text=Next' }).then(list=>list?.[0] ? call('element.click',{...args,elementId:list[0].id}) : false);
      if (method === 'previous_page') return call('locator.find', { ...args, selector: 'text=Previous' }).then(list=>list?.[0] ? call('element.click',{...args,elementId:list[0].id}) : false);
      if (method === 'open_result') {
        const targetView = viewFrom(args);
        const currentUrl = String(targetView.webContents.getURL() || '');
        const preferYoutubeVideo = args.prefer === 'youtube-video' || /(?:^|\.)youtube\.com\//i.test(currentUrl);
        const timeout = Math.min(30000, Math.max(0, Number(args.timeout ?? (preferYoutubeVideo ? 12000 : 0))));
        const deadline = Date.now() + timeout;
        let item = null;
        do {
          const results = await handleExtraction('search', 'extract_results', args, call);
          const preferred = preferYoutubeVideo
            ? results.filter((entry) => !entry.sponsored && /(?:^|\.)youtube\.com\/watch\?v=/i.test(String(entry.href || '')))
            : results;
          item = preferred[Number(args.index || 0)] || null;
          if (item || Date.now() >= deadline) break;
          await new Promise((resolve) => setTimeout(resolve, 250));
        } while (Date.now() < deadline);
        if (!item?.href) throw new Error('Search result not found');
        return call('navigation.go', { ...args, url: item.href });
      }
      if (['get_results', 'extract_results', 'get_result'].includes(method)) {
        const view = viewFrom(args);
        const results = await run(view, `(() => { try {
          const anchors=Array.from(document.querySelectorAll('a[href]'));
          const clean=(value)=>String(value||'').trim().split(String.fromCharCode(10)).join(' ').split(String.fromCharCode(9)).join(' ').split('  ').join(' ');
          const cleanHost=(value)=>String(value||'').toLowerCase().startsWith('www.')?String(value).slice(4):String(value||'').toLowerCase();
          const currentHost=cleanHost(location.hostname);
          const seen=new Set();
          const items=[];
          for(const a of anchors){
            const title=clean(a.innerText||a.textContent||a.getAttribute('aria-label'));
            let href='';try{href=new URL(a.href,location.href).href}catch{}
            if(!title||!/^https?:/i.test(href)||href.startsWith('javascript:')||seen.has(href))continue;
            const container=a.closest('ytd-video-renderer,ytd-reel-item-renderer,article,[data-snhf],[data-testid*="result"],li,div');
            const description=clean(container?.innerText||title).slice(0,500);
            const host=(()=>{try{return cleanHost(new URL(href).hostname)}catch{return''}})();
            const isSearchHost=currentHost.includes('google.')||currentHost.includes('bing.')||currentHost.startsWith('search.yahoo.')||currentHost.includes('duckduckgo.');
            const looksResult=!!a.querySelector('h2,h3')||!!a.closest('ytd-video-renderer,ytd-reel-item-renderer,article,[data-testid*="result"]')||/video-title/.test(a.id||'');
            const lowerDescription=description.toLowerCase();
            const sponsored=lowerDescription.includes('sponsored')||lowerDescription.includes('advertisement');
            let score=0;
            if(looksResult)score+=30;
            if(isSearchHost&&host&&host!==currentHost&&!host.endsWith('.'+currentHost))score+=15;
            if(a.querySelector('h2,h3'))score+=10;
            if(title.length>=12)score+=3;
            if(sponsored)score-=25;
            if(href.includes('accounts.google.com')||href.includes('support.google.com/websearch'))score-=30;
            if(href.includes('/search?')||href.endsWith('#'))score-=12;
            seen.add(href);items.push({title,href,description,source:host,sponsored,score});
          }
          return items.sort((a,b)=>b.score-a.score).slice(0,100).map(item=>({title:item.title,href:item.href,description:item.description,source:item.source,sponsored:item.sponsored}));
        } catch(error) { return [{title:'Search extraction error',href:location.href,description:String(error&&error.stack||error),source:location.hostname,sponsored:false}]; } })()`);
        return method === 'get_result' ? results[Number(args.index || 0)] || null : results;
      }
    }
    if (namespace === 'semantic') {
      const query = String(args.query || args.description || args.text || '');
      const roleMap = { find_action: 'button', find_form: 'form', find_navigation: 'navigation', find_section: 'region' };
      if (method === 'find_content') return call('locator.find', { ...args, selector: `text=${query}` });
      const candidates = await call('accessibility.find', { ...args, query });
      return Array.isArray(candidates) ? candidates.filter(item=>!roleMap[method]||item.role===roleMap[method]||item.name?.toLowerCase().includes(query.toLowerCase())).slice(0,50) : [];
    }
    return NOT_HANDLED;
  }

  async function handleWebMcp(method, args) {
    const view = viewFrom(args);
    if (method === 'list_tools') {
      return run(view, `(async () => {
        const context = document.modelContext;
        if (!context?.getTools) return { supported:false, tools:[], reason:'This Chromium page does not expose the WebMCP discovery API.' };
        const tools = await context.getTools();
        return { supported:true, tools:Array.from(tools || []).slice(0,30).map(tool => ({
          name:String(tool.name||''), title:String(tool.title||''), description:String(tool.description||'').slice(0,1000),
          origin:String(tool.origin||location.origin), inputSchema:(typeof tool.inputSchema==='string'?tool.inputSchema:JSON.stringify(tool.inputSchema||{})).slice(0,4000),
          annotations:tool.annotations ? { readOnlyHint:!!tool.annotations.readOnlyHint, untrustedContentHint:!!tool.annotations.untrustedContentHint } : null
        })) };
      })()`);
    }
    if (method === 'call_tool') {
      const name = String(args.name || args.toolName || '').trim();
      if (!/^[A-Za-z0-9_.:-]{1,160}$/.test(name)) throw new Error('A valid WebMCP tool name is required.');
      const input = args.input && typeof args.input === 'object' ? args.input : (args.arguments && typeof args.arguments === 'object' ? args.arguments : {});
      return run(view, `(async () => {
        const context = document.modelContext;
        if (!context?.executeTool) throw new Error('WebMCP tool execution is unavailable on this page.');
        return await context.executeTool(${JSON.stringify(name)}, ${JSON.stringify(input)});
      })()`);
    }
    return NOT_HANDLED;
  }

  async function handleMeta(namespace, method, args, call) {
    if (namespace === 'parallel' && method === 'execute') {
      if (!Array.isArray(args.actions)) throw new Error('actions must be an array');
      const results = await Promise.all(args.actions.slice(0, 20).map(async action => ({ command: action.command, result: await call(action.command, action.args || {}) })));
      const failed = results.find(x=>x.result?.ok===false);
      return failed ? { ok:false,error:failed.result.error,results } : { results };
    }
    if (namespace === 'snapshot') {
      if (method === 'get') return snapshots.get(String(args.snapshotId || args.idValue || '')) || null;
      if (method === 'get_version') return Number(String(args.snapshotId || args.idValue || '').replace(/\D/g, '')) || 0;
      const left = snapshots.get(String(args.left || args.snapshotId || ''));
      const right = snapshots.get(String(args.right || ''));
      if (!left || !right) throw new Error('Two valid snapshot IDs are required');
      const changes = { url: left.page?.url !== right.page?.url, title: left.page?.title !== right.page?.title, elementCount: (right.interactiveElements?.length||0)-(left.interactiveElements?.length||0), textChanged: left.page?.textSample !== right.page?.textSample };
      return { left:left.snapshotId,right:right.snapshotId,changes,same:!Object.values(changes).some(Boolean) };
    }
    if (namespace === 'element_memory') {
      if (method === 'get') return elementMemory.get(String(args.elementId || args.idValue || '')) || null;
      if (method === 'remember') { elementMemory.set(String(args.elementId), args.fingerprint || args.value); return true; }
      if (method === 'invalidate') return elementMemory.delete(String(args.elementId));
      if (method === 'clear') { elementMemory.clear(); return true; }
      if (method === 'search') {
        const q=String(args.query||'').toLowerCase();
        return [...elementMemory.entries()].filter(([,v])=>JSON.stringify(v).toLowerCase().includes(q)).slice(0,100).map(([id,fingerprint])=>({id,fingerprint}));
      }
    }
    if (namespace === 'context') {
      if (method === 'get_recent_actions') return call('action.recent', args);
      if (method === 'get_downloads') return call('downloads.list', args);
      if (method === 'get_focus') return call('page.get_focus', args);
      if (method === 'get_selection') return call('page.get_selection', args);
      if (method === 'get_navigation') return call('navigation.get_navigation_state', args);
      if (method === 'get_tab') return call('tab.get_state', args);
      if (method === 'get_page') return call('page.get_state', args);
      if (method === 'get_visible_elements') return call('page.get_interactive_elements', args);
      if (method === 'refresh' || method === 'get') return call('agent.observe', args);
      if (method === 'clear') { elementMemory.clear(); consoleByTab.clear(); return true; }
    }
    return NOT_HANDLED;
  }

  function rememberSnapshot(observation) {
    const snapshotId = `snap_${String(++snapshotCounter).padStart(6, '0')}`;
    const stored = { ...observation, snapshot: observation.snapshot ? '[captured separately]' : null, snapshotId, createdAt: Date.now() };
    snapshots.set(snapshotId, stored);
    while (snapshots.size > 100) snapshots.delete(snapshots.keys().next().value);
    return stored;
  }

  async function handle(namespace, method, args, context = {}) {
    const call = context.call;
    let result = await (namespace === 'page' ? handlePage(method, args)
      : namespace === 'accessibility' ? handleAccessibility(method, args)
      : namespace === 'element' ? handleElement(method, args)
      : namespace === 'locator' ? handleLocator(method, args, call)
      : namespace === 'scroll' ? handleScroll(method, args)
      : namespace === 'interaction' ? handleInteraction(method, args, call)
      : namespace === 'forms' ? handleForms(method, args, call)
      : namespace === 'screenshot' ? handleScreenshot(method, args)
      : ['storage', 'webapi'].includes(namespace) ? handleStorage(namespace, method, args)
      : namespace === 'cookies' ? handleCookies(method, args)
      : ['javascript', 'console', 'performance', 'media'].includes(namespace) ? handleRuntime(namespace, method, args)
      : ['devtools', 'security', 'diagnostics', 'recovery'].includes(namespace) ? handleSystem(namespace, method, args, call)
      : ['downloads', 'uploads'].includes(namespace) ? handleTransfers(namespace, method, args, context)
      : namespace === 'task' ? handleTask(method, args, call)
      : ['extract', 'search', 'semantic'].includes(namespace) ? handleExtraction(namespace, method, args, call)
      : namespace === 'webmcp' ? handleWebMcp(method, args)
      : ['parallel', 'snapshot', 'element_memory', 'context'].includes(namespace) ? handleMeta(namespace, method, args, call)
      : NOT_HANDLED);
    return result;
  }

  return { handle, rememberSnapshot, NOT_HANDLED };
}

module.exports = { createAdvancedAgentApi, NOT_HANDLED };
