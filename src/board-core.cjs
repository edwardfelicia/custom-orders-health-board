/** Custom Orders Health Board. Free, read-only ClickUp edition. */
const BOARD_TZ = 'America/New_York';
const BOARD_LIST_ID = '901327795187';
const BOARD_DOMAIN = 'norsefoundry.com';
const BOARD_SHEET_NAMES = ['Config', 'Orders', 'ChangeLog', 'SyncLog'];
const TERMINAL_STATUSES = ['abandoned', 'cancelled', 'complete'];
// Pipeline labels mirror the Dec 13 Playbook (R99, R100). Legacy ClickUp
// statuses map to their replacement stages until list configuration is migrated.
// Mold and non-mold orders may visit stages in different sequences.
const STAGE_ORDER = ['Inquiry','Quote sent','Sample','Client approval','Awaiting deposit',
  'Production','Final payment','In shipping','Issue','Delivered'];
const STATUS_STAGES = {
  'paused':'Parked',
  'inquiry':'Inquiry',
  'quote sent':'Quote sent',
  'sample':'Sample',
  'sample invoiced':'Sample', // legacy
  'sample shipped':'Sample',  // legacy
  'client approval':'Client approval',
  'artwork: in progress':'Client approval', // legacy
  'artwork: for approval':'Client approval', // legacy
  'awaiting deposit':'Awaiting deposit',
  'production':'Production',
  'pre-production confirm':'Production', // legacy
  'in production':'Production', // legacy
  'final payment':'Final payment',
  'in shipping':'In shipping',
  'issue':'Issue',
  'delivered':'Delivered',
  'abandoned':'Closed',
  'cancelled':'Closed',
  'complete':'Closed'
};
const BOARD_FIELD_IDS = {
  waiting_on: '91e265d2-9556-4ad8-8f69-1a18082d7484',
  payment_status: '59d82e37-89b2-4348-9d2e-c97ef4eafe3c',
  production_eta: '5e6d2e6c-38ef-4644-bbe4-2ac3dbe2135f',
  company_name_short: '2811a2d5-c477-4766-b592-3781714eee9a',
  company_name: 'f7c5da6a-1fe0-42c0-9eb3-50e6eb791d0a',
  customer_name: '868e2ca0-65f8-4fef-b846-5488b67cd259',
  order_number_short: '8f7f7c59-0782-4521-a1c8-4fccbb113c79',
  order_number: '9e308f69-d707-4fca-9612-7b6bdc77da67'
};
const ORDER_COLUMNS = [
  'task_id','name','url','status','stage','waiting_on','payment_status',
  'due_date','production_eta','company','customer_name','order_no',
  'date_created','date_updated','date_closed','status_since','status_since_source',
  'waiting_since','delivered_on','issue_type','delivered_on_field_exists','issue_type_field_exists',
  'health','flags_json','synced_at'
];
const CHANGE_COLUMNS = ['detected_at','task_id','field','old_value','new_value'];
const SYNC_COLUMNS = ['started_at','duration_ms','tasks_read','api_calls','result','error_text'];
const CONFIG_DEFAULTS = [
  ['list_id', BOARD_LIST_ID, 'Only New Custom Orders, no other ClickUp lists.'],
  ['timezone', BOARD_TZ, 'Health checks use US Eastern calendar days (EST/EDT).'],
  ['due_soon_days', '2', 'H2'],
  ['my_move_amber_days', '3', 'H4'],
  ['my_move_red_days', '7', 'H4'],
  ['chase_vicky_amber', '5', 'H5, proposed'],
  ['chase_vicky_red', '10', 'H5, proposed'],
  ['chase_drew_amber', '2', 'H5, proposed'],
  ['chase_drew_red', '5', 'H5, proposed'],
  ['chase_tim_amber', '5', 'H5, proposed'],
  ['chase_tim_red', '10', 'H5, proposed'],
  ['chase_arra_amber', '3', 'H5, proposed'],
  ['chase_arra_red', '7', 'H5, proposed'],
  ['chase_customer_quote_amber', '7', 'H5, follow-up window'],
  ['chase_customer_quote_red', '13', 'H5, follow-up window'],
  ['chase_customer_inquiry_amber', '10', 'H5, no red for inquiry'],
  ['chase_customer_payment_amber', '5', 'H5, proposed'],
  ['chase_customer_payment_red', '10', 'H5, proposed'],
  ['chase_customer_other_amber', '7', 'H5, proposed'],
  ['chase_customer_other_red', '14', 'H5, proposed'],
  ['closeout_days', '30', 'R100: Delivered On starts the 30-day watch.'],
  ['abandon_days', '30', 'R66: review possible no-reply, verify actual NF email and all payments first.'],
  ['stale_sync_hours', '1', 'Last healthy sync older than this warns on the page. GitHub aims for 30-minute refresh, with 30-minute grace.'],
  ['allowed_viewers', '', 'Optional comma-separated NF account emails. Empty means domain viewers.']
];
const CONFIG_COLUMNS = ['key','value','note'];


function configNumber_(cfg, key, fallback) {
  const num = Number(cfg[key]);
  return (cfg[key] !== '' && Number.isFinite(num) && num >= 0) ? num : fallback;
}
function getStage_(status) { return STATUS_STAGES[String(status || '').toLowerCase()] || 'Unknown'; }
function isTerminal_(status) { return TERMINAL_STATUSES.indexOf(String(status || '').toLowerCase()) >= 0; }
function dayISO_(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(Number(value) || value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone:BOARD_TZ, year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(date);
  const p = name => parts.find(item => item.type === name).value;
  return p('year') + '-' + p('month') + '-' + p('day');
}
// ClickUp date-only custom fields can be encoded as midnight UTC rather
// than an instant in the viewer's working timezone. Preserve those calendar
// dates instead of inadvertently subtracting a day during the ET switch.
function clickUpDateISO_(value){
  if(value===null||value===undefined||value==='')return '';
  if(/^\d{4}-\d\d-\d\d$/.test(String(value))){
    const v=String(value);
    return new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v?v:'';
  }
  const date=value instanceof Date?value:new Date(Number(value)||value);
  if(!Number.isFinite(date.getTime()))return '';
  if(date.getUTCHours()===0&&date.getUTCMinutes()===0&&
    date.getUTCSeconds()===0&&date.getUTCMilliseconds()===0)
    return date.toISOString().slice(0,10);
  // Preserve the source's long-established ClickUp date-only convention.
  // The health calculation clock is ET, but the calendar date selected in
  // ClickUp is NOT a timestamp to shift backward by five hours.
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',
    year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const get=k=>parts.find(p=>p.type===k)?.value||'';
  return get('year')+'-'+get('month')+'-'+get('day');
}
function dateTimeISO_(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(Number(value) || value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : '';
}
function easternToday_(time) { return dayISO_(time || new Date()); }
function daysBetween_(fromDay, toDay) {
  if (!fromDay || !toDay) return null;
  // Compare plain ET calendar dates, not elapsed milliseconds across DST.
  const a = String(fromDay).slice(0, 10).split('-').map(Number);
  const b = String(toDay).slice(0, 10).split('-').map(Number);
  if (a.length !== 3 || b.length !== 3 || a.some(isNaN) || b.some(isNaN)) return null;
  return Math.round((Date.UTC(b[0], b[1]-1, b[2]) - Date.UTC(a[0], a[1]-1, a[2])) / 86400000);
}
function safeTaskUrl_(task) {
  const v = String(task.url || '');
  return /^https:\/\/app\.clickup\.com\//.test(v) ? v : 'https://app.clickup.com/t/' + encodeURIComponent(String(task.id));
}

function fieldText_(task, fieldId, fieldDefs, asDropdown) {
  const fields = task.custom_fields || [];
  const field = fields.find(function (item) { return String(item.id) === fieldId; });
  if (!field || field.value === null || field.value === undefined || field.value === '') return '';
  const val = field.value;
  if (!asDropdown) {
    if (typeof val === 'string' || typeof val === 'number') return String(val);
    return '';
  }
  const def = fieldDefs[fieldId] || field;
  const opts = ((def.type_config || {}).options || []);
  // ClickUp dropdown values may be option ID or numeric orderindex.
  const option = opts.find(function (opt) {
    return String(opt.id) === String(val) || String(opt.orderindex) === String(val) ||
      (val && typeof val === 'object' && String(opt.id) === String(val.id));
  });
  if (option) return String(option.name || option.label || '');
  if (val && typeof val === 'object' && val.name) return String(val.name);
  return 'Unknown option: ' + String(val);
}
function fieldDefinitionByName_(defs, name) {
  return Object.values(defs || {}).find(function (f) {
    return String(f.name || '').trim().toLowerCase() === name.toLowerCase();
  }) || null;
}
function namedFieldText_(task, defs, name, asDropdown) {
  const def=fieldDefinitionByName_(defs,name);
  return def ? fieldText_(task,String(def.id),defs,asDropdown) : '';
}
function normalizeTask_(task, defs, prev, stamp) {
  const id = String(task.id || '');
  if (!id) throw new Error('ClickUp returned a task without an id.');
  const status = String((task.status || {}).status || '').trim().toLowerCase();
  const waiting = fieldText_(task, BOARD_FIELD_IDS.waiting_on, defs, true);
  const pay = fieldText_(task, BOARD_FIELD_IDS.payment_status, defs, true);
  const company = fieldText_(task, BOARD_FIELD_IDS.company_name_short, defs, false) ||
    fieldText_(task, BOARD_FIELD_IDS.company_name, defs, false);
  const orderNo = fieldText_(task, BOARD_FIELD_IDS.order_number_short, defs, false) ||
    fieldText_(task, BOARD_FIELD_IDS.order_number, defs, false);
  const statusUnchanged = prev && prev.status === status;
  const waitingUnchanged = prev && prev.waiting_on === waiting;
  const statusSince = statusUnchanged && prev.status_since ? prev.status_since :
    (prev ? stamp : (dateTimeISO_(task.date_updated) || stamp));
  const source = statusUnchanged && prev.status_since_source ? prev.status_since_source :
    (prev ? 'snapshot' : 'estimate');
  const waitingSince = waitingUnchanged && prev.waiting_since ? prev.waiting_since :
    (prev ? stamp : statusSince);
  const normalized={
    task_id:id, name:String(task.name || '(untitled)'), url:safeTaskUrl_(task),
    assignees:(Array.isArray(task.assignees)?task.assignees:[])
      .filter(a=>a&&/^\d{1,30}$/.test(String(a.id||'')))
      .slice(0,12).map(a=>({id:String(a.id),name:String(a.username||'').includes('@')?
        'ClickUp member '+String(a.id):String(a.username||('ClickUp member '+a.id)).slice(0,75)})),
    status:status, stage:getStage_(status), waiting_on:waiting, payment_status:pay,
    priority:String(task.priority?.priority||'').toLowerCase(),
    due_date:clickUpDateISO_(task.due_date),
    production_eta:clickUpDateISO_(fieldText_(task, BOARD_FIELD_IDS.production_eta, defs, false)),
    // These are optional while EJ completes the ClickUp setup. Never fill a
    // receipt date from status or task date; only an explicit field counts.
    delivered_on:clickUpDateISO_(namedFieldText_(task,defs,'Delivered On',false)),
    // Explicit Next Review Date, if configured in ClickUp; never infer from due_date.
    next_review_on:(fieldDefinitionByName_(defs,'Next Review Date')?.type==='date')?clickUpDateISO_(namedFieldText_(task,defs,'Next Review Date',false)):'',
    issue_type:namedFieldText_(task,defs,'Issue Type',true),
    delivered_on_field_exists:Boolean(fieldDefinitionByName_(defs,'Delivered On')),
    issue_type_field_exists:Boolean(fieldDefinitionByName_(defs,'Issue Type')),
    company:company, customer_name:fieldText_(task, BOARD_FIELD_IDS.customer_name, defs, false),
    order_no:orderNo, date_created:dateTimeISO_(task.date_created),
    date_updated:dateTimeISO_(task.date_updated), date_closed:dateTimeISO_(task.date_closed),
    status_since:statusSince, status_since_source:source, waiting_since:waitingSince,
    health:'green', flags_json:'[]', synced_at:stamp
  };
  const context=require('./review-context.cjs').sourceReview(task,'custom',normalized);
  return context?{...normalized,review_context:context}:normalized;
}

/** Health rules H1 through H12. Pure functions, easily tested offline. */
const HEALTH_ORDER = {red:0, amber:1, green:2, parked:3, closed:4};
const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function readableDay_(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso).slice(0, 10))) return 'unknown';
  const bits = String(iso).slice(0, 10).split('-');
  return MONTH_ABBR[Number(bits[1]) - 1] + ' ' + Number(bits[2]);
}
function daysInCurrentStatus_(o, today) { return daysBetween_(String(o.status_since || '').slice(0,10), today); }
function daysWaiting_(o, today) { return daysBetween_(String(o.waiting_since || o.status_since || '').slice(0,10), today); }
function addHealthFlag_(flags, id, severity, reason) { flags.push({id:id, severity:severity, reason:reason}); }
function chaseLimits_(o, cfg) {
  const who=String(o.waiting_on || '').toLowerCase();
  if (['vicky','drew','tim','arra'].includes(who)) {
    return [configNumber_(cfg,'chase_'+who+'_amber',5),
      configNumber_(cfg,'chase_'+who+'_red',10)];
  }
  if (who!=='customer') return null;
  // Inquiry is a legitimate resting stage while a client decides (R64).
  // A missing or past due review date is handled by H1/H3 instead.
  if (o.status==='inquiry') return null;
  if (o.status==='quote sent') return [
    configNumber_(cfg,'chase_customer_quote_amber',7),
    configNumber_(cfg,'chase_customer_quote_red',13)
  ];
  if (['sample invoiced','awaiting deposit','final payment'].includes(o.status)) {
    return [configNumber_(cfg,'chase_customer_payment_amber',5),
      configNumber_(cfg,'chase_customer_payment_red',10)];
  }
  // New Sample may be awaiting physical approval, not an unpaid invoice.
  return [configNumber_(cfg,'chase_customer_other_amber',7),
    configNumber_(cfg,'chase_customer_other_red',14)];
}
function scoreOrder_(input, cfg, today) {
  const o=Object.assign({},input);
  const flags=[];
  const dueDelta=daysBetween_(today,o.due_date);
  const inStatus=daysInCurrentStatus_(o,today);
  const waitingDays=daysWaiting_(o,today);
  const deliveryDays=daysBetween_(o.delivered_on,today);
  o.stage=getStage_(o.status);
  o.days_in_status=inStatus;
  o.days_waiting=waitingDays;
  o.days_since_delivery=deliveryDays;
  o.due_in_days=dueDelta;
  o.is_parked=o.status==='paused';
  o.is_terminal=isTerminal_(o.status);
  const estimated=o.status_since_source==='estimate'?' (estimated)':'';
  const pay=String(o.payment_status||'').trim();
  const settled=['Paid in Full','No Payment Needed'].includes(pay);
  const productionAuthorized=settled||pay==='Deposit Paid';

  function finish() {
    o.health=flags.some(f=>f.severity==='red')?'red':(flags.length?'amber':'green');
    o.flags=flags;
    o.flags_json=JSON.stringify(flags);
    return o;
  }
  function checkShipmentPayment() {
    // Multiple Order and blanks cannot establish payment, while No Payment
    // Needed is an explicitly recorded trade/credit/no-bill path (R99).
    if (settled) return;
    if (!pay || pay==='Multiple Order') {
      addHealthFlag_(flags,'H7','amber',
        'Shipment payment/exception unverified (Payment Status: '+(pay||'not set')+'). Check records');
    } else {
      addHealthFlag_(flags,'H7','red',
        'Shipment stage with Payment Status "'+pay+'". Verify final balance or Drew-approved exception');
    }
  }

  if (o.is_terminal) {
    o.health='closed';o.flags=flags;o.flags_json='[]';return o;
  }
  if (o.is_parked) {
    if (dueDelta!==null&&dueDelta<0) {
      addHealthFlag_(flags,'H10','amber','Paused review date '+readableDay_(o.due_date)+
        ' passed '+(-dueDelta)+' days ago');
    }
    o.health=flags.length?'amber':'parked';o.flags=flags;o.flags_json=JSON.stringify(flags);return o;
  }
  if (o.status==='delivered') {
    // The shipment due date is no longer a delivery-delay check.
    // The 30-day watch can only start from an explicit Delivered On date (R100).
    checkShipmentPayment();
    if (o.delivered_on_field_exists===false) {
      addHealthFlag_(flags,'H8','amber',
        'Delivered On field not configured in ClickUp; receipt date and 30-day watch unverified');
    } else if (!o.delivered_on) {
      addHealthFlag_(flags,'H8','amber',
        'Delivered On not recorded. Verify client receipt before starting the 30-day watch');
    } else if (deliveryDays!==null && deliveryDays<0) {
      addHealthFlag_(flags,'H8','amber',
        'Delivered On '+readableDay_(o.delivered_on)+' is in the future. Verify receipt date');
    } else if (deliveryDays!==null &&
      deliveryDays>=configNumber_(cfg,'closeout_days',30)) {
      addHealthFlag_(flags,'H8','amber',
        '30-day watch since Delivered On has elapsed ('+deliveryDays+
        ' days). Confirm no open Issue, all shipments, payment and assigned actions before Complete');
    }
    // Within 30 days Delivered can be green while still in its watch period.
    return finish();
  }

  // H1/H2/H3: the ClickUp due date is a next milestone / follow-up,
  // not proof the factory missed a customer delivery promise (R66).
  if (dueDelta!==null && dueDelta<0) {
    addHealthFlag_(flags,'H1','red','ClickUp due/review date '+
      readableDay_(o.due_date)+' passed '+(-dueDelta)+' days ago');
  }
  if (dueDelta!==null && dueDelta>=0 &&
    dueDelta<=configNumber_(cfg,'due_soon_days',2) &&
    (!o.waiting_on || o.waiting_on==='Nobody')) {
    addHealthFlag_(flags,'H2','amber','Review due in '+dueDelta+' days, your move');
  }
  if (!o.due_date) addHealthFlag_(flags,'H3','amber','No next review or milestone due date recorded');

  if (o.waiting_on==='Nobody' && waitingDays!==null) {
    const amberDays=configNumber_(cfg,'my_move_amber_days',3);
    const redDays=configNumber_(cfg,'my_move_red_days',7);
    if (waitingDays>=redDays) addHealthFlag_(flags,'H4','red',
      'Your move for '+waitingDays+' days'+estimated);
    else if (waitingDays>=amberDays) addHealthFlag_(flags,'H4','amber',
      'Your move for '+waitingDays+' days'+estimated);
  }
  // ClickUp field-change ages are estimates, not email or factory evidence.
  const limits=chaseLimits_(o,cfg);
  if (limits && waitingDays!==null) {
    const label='Waiting on '+o.waiting_on+' '+waitingDays+' days'+estimated+
      ' (ClickUp estimate; verify actual milestone)';
    if (limits[1]!==null && waitingDays>=limits[1]) {
      addHealthFlag_(flags,'H5','red',label);
    } else if (waitingDays>=limits[0]) {
      addHealthFlag_(flags,'H5','amber',label);
    }
  }
  if (!o.waiting_on) addHealthFlag_(flags,'H6','amber','Set Waiting On to the actual next owner');
  if (String(o.waiting_on||'').startsWith('Unknown option:')) {
    addHealthFlag_(flags,'H6','amber','Waiting On dropdown option could not be resolved');
  }

  if (o.stage==='Production') {
    if (!productionAuthorized) {
      const missingOrSample=!pay||pay==='Sample Paid';
      addHealthFlag_(flags,'H7',missingOrSample?'red':'amber',
        'Production payment/exception gate not verified (Payment Status: '+
        (pay||'not set')+'). Check deposit and Drew rulings; do not assume unpaid');
    }
  }
  if (o.status==='in shipping') checkShipmentPayment();
  if (o.status==='awaiting deposit' &&
    ['Deposit Paid','Paid in Full','No Payment Needed'].includes(pay)) {
    addHealthFlag_(flags,'H7','amber',
      'Payment gate marked satisfied while still Awaiting deposit; verify current stage before moving');
  }
  if (o.status==='final payment'&&settled) {
    addHealthFlag_(flags,'H7','amber',
      'Payment marked settled; verify separate shipping authorization and next stage');
  }

  // H9 is only tested when an ETA was explicitly recorded. A blank ETA is
  // correct until Vicky confirms the start, even in Production (R99).
  const etaDelta=daysBetween_(today,o.production_eta);
  if (o.stage==='Production' && etaDelta!==null && etaDelta<0) {
    addHealthFlag_(flags,'H9','red','Recorded production ETA '+
      readableDay_(o.production_eta)+' passed '+(-etaDelta)+
      ' days ago. Verify the supplier milestone and updated ETA');
  }

  // R66 depends on the client's last reply, NF's last actual outbound email
  // and *no payment*. The board has none of that email/payment history.
  // This is a possible check only, never a finding of abandonment.
  if (o.status==='quote sent' && o.waiting_on==='Customer' &&
    !pay && waitingDays!==null &&
    waitingDays>=configNumber_(cfg,'abandon_days',30)) {
    addHealthFlag_(flags,'H11','amber',
      'Possible 30-day follow-up review ('+waitingDays+
      ' days in ClickUp'+estimated+'). Verify last NF email, client replies and zero payments before proposing Abandoned');
  }

  if (o.status==='issue') {
    addHealthFlag_(flags,'H13','red',
      'Issue stage is open'+(o.issue_type?' ('+o.issue_type+')':'')+
      '. Confirm scope, owner and Drew-approved remedy; do not mark Complete');
    if (o.issue_type_field_exists===false) {
      addHealthFlag_(flags,'H14','amber','Issue Type field not configured in ClickUp');
    } else if (!o.issue_type) {
      addHealthFlag_(flags,'H14','amber','Issue Type not recorded');
    }
  }
  if (o.stage==='Unknown') {
    addHealthFlag_(flags,'H12','red','Unrecognized ClickUp status "'+
      o.status+'". Check stage mapping; do not silently place into pipeline');
  }
  return finish();
}
function prioritySort_(a,b) {
  return (HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health]) ||
    ((a.due_date || '9999-12-31').localeCompare(b.due_date || '9999-12-31')) ||
    String(a.name).localeCompare(String(b.name));
}

function buildOutcomes_(orders, changeRows, today, windowDays) {
  const cutoff = windowDays ? dayISO_(new Date(Date.now() - windowDays * 86400000)) : '';
  const opened = orders.filter(function (o) {
    return Boolean(o.date_created && (!cutoff || String(o.date_created).slice(0,10) >= cutoff));
  });
  // Deposit-first mold orders and digital proof approvals do not prove a
  // physical sample has happened. Only an observed Sample stage (or a later
  // unambiguous fulfillment stage) contributes to this historical indicator.
  const sampledStages = ['Sample','Production','Final payment','In shipping','Delivered','Issue'];
  const touchedAdvanced = {};
  changeRows.filter(function (change) { return change.field === 'status'; }).forEach(function (change) {
    if (sampledStages.includes(getStage_(change.new_value)))
      touchedAdvanced[change.task_id] = true;
  });
  const reached = opened.filter(function (o) {
    return sampledStages.includes(o.stage) || o.status === 'complete' || touchedAdvanced[o.task_id];
  });
  const finishes = orders.filter(function (o) {
    const finishedDate = String(o.date_closed || o.date_updated || '').slice(0,10);
    return isTerminal_(o.status) && (!cutoff || finishedDate >= cutoff);
  });
  return {
    period:windowDays || 'all',opened:opened.length,reached_sample:reached.length,
    conversion_pct:opened.length ? Math.round(1000 * reached.length / opened.length) / 10 : null,
    delivered_or_complete:orders.filter(function (o) {
      const date = String(o.date_closed || o.date_updated || '').slice(0,10);
      return ['delivered','complete'].indexOf(o.status) >= 0 && (!cutoff || date >= cutoff);
    }).length,
    abandoned:finishes.filter(function (o) {return o.status === 'abandoned';}).length,
    cancelled:finishes.filter(function (o) {return o.status === 'cancelled';}).length,
    complete:finishes.filter(function (o) {return o.status === 'complete';}).length
  };
}
function median_(numbers) {
  if (!numbers.length) return null;
  const sorted = numbers.slice().sort(function(a,b){return a-b;});
  const mid = Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}
function buildStageTimes_(orders, changes) {
  const finished = {};
  orders.filter(function (o) { return isTerminal_(o.status); }).forEach(function (o) { finished[o.task_id]=true; });
  const grouped = {};
  changes.forEach(function (c) {
    if (c.field !== 'status' || c.old_value === '(baseline)' || !finished[c.task_id]) return;
    (grouped[c.task_id] = grouped[c.task_id] || []).push(c);
  });
  const durations = {};
  Object.keys(grouped).forEach(function (taskId) {
    const arr = grouped[taskId].sort(function (a,b) { return a.detected_at.localeCompare(b.detected_at); });
    for (let i=0; i<arr.length-1; i++) {
      const prev=arr[i], next=arr[i+1], stage=getStage_(prev.new_value);
      if (STAGE_ORDER.indexOf(stage) < 0) continue;
      const days = daysBetween_(prev.detected_at.slice(0,10),next.detected_at.slice(0,10));
      if (days !== null && days >= 0) (durations[stage] = durations[stage] || []).push(days);
    }
  });
  return STAGE_ORDER.map(function(stage) {
    const vals = durations[stage] || [];
    return {stage:stage,samples:vals.length,median_days:median_(vals),slowest_days:vals.length ? Math.max.apply(null,vals) : null};
  });
}
function buildHistory_(orders, changes) {
  const today = easternToday_(new Date());
  return {
    outcomes:{'30':buildOutcomes_(orders,changes,today,30),'90':buildOutcomes_(orders,changes,today,90),'all':buildOutcomes_(orders,changes,today,null)},
    stage_times:buildStageTimes_(orders,changes),
    finished:orders.filter(function (o) { return isTerminal_(o.status); }).map(function (o) {
      const closed = o.date_closed || '';
      const duration = closed && o.date_created ? daysBetween_(o.date_created.slice(0,10),closed.slice(0,10)) : null;
      return { task_id:o.task_id,name:o.name,url:o.url,company:o.company,customer_name:o.customer_name,
        status:o.status,created:o.date_created,closed:closed,total_days:duration};
    }).sort(function (a,b) {return String(b.closed).localeCompare(String(a.closed));})
  };
}

function rowToBoard_(row, today) {
  let flags = Array.isArray(row.flags) ? row.flags : [];
  if (!flags.length && row.flags_json) {
    try { flags = JSON.parse(row.flags_json); }
    catch (e) { flags = [{id:'DATA',severity:'amber',reason:'Health flags could not be read'}]; }
  }
  return {
    ...row,
    flags,
    is_parked:row.status === 'paused', is_terminal:isTerminal_(row.status),
    days_waiting:daysWaiting_(row,today),
    days_in_status:daysInCurrentStatus_(row,today),
    days_since_delivery:daysBetween_(row.delivered_on,today)
  };
}
function assembleBoard_(orders, changes, syncRows, cfg, stamp, moldOrders = []) {
  const now = new Date(stamp);
  const today = easternToday_(now);
  const rows = orders.map(o => rowToBoard_(o,today));
  const latest = syncRows.length ? syncRows[syncRows.length-1] : null;
  const lastOk = syncRows.slice().reverse().find(e => e.result === 'ok');
  const lastSync = lastOk ? lastOk.started_at : (rows[0] ? rows[0].synced_at : '');
  const staleHrs = configNumber_(cfg,'stale_sync_hours',1);
  const syncAgeHours = lastSync ? (now.getTime()-new Date(lastSync).getTime())/3600000 : null;
  const active = rows.filter(o=>!o.is_terminal && !o.is_parked && o.status !== 'delivered');
  const closeout = rows.filter(o=>o.status === 'delivered');
  const parked = rows.filter(o=>o.is_parked);
  const moldActive = moldOrders.filter(o=>!o.is_terminal);
  const counts = {
    red:active.filter(o=>o.health==='red').length,
    amber:active.filter(o=>o.health==='amber').length + parked.filter(o=>o.health==='amber').length,
    green:active.filter(o=>o.health==='green').length,
    parked:parked.length,parked_overdue:parked.filter(o=>o.health==='amber').length,active:active.length,
    closeout:closeout.length,closeout_red:closeout.filter(o=>o.health==='red').length,
    closeout_amber:closeout.filter(o=>o.health==='amber').length
  };
  const pipeline = STAGE_ORDER.filter(stage=>stage!=='Delivered').map(stage=>{
    const group=active.filter(o=>o.stage===stage);
    return {stage,total:group.length,red:group.filter(o=>o.health==='red').length,
      amber:group.filter(o=>o.health==='amber').length};
  });
  const myMove = active.filter(o=>!o.waiting_on || o.waiting_on==='Nobody' ||
    o.flags.some(f=>['H6','H7','H8'].includes(f.id))).sort(prioritySort_);
  const chase=['Vicky','Drew','Customer','Tim','Arra'].map(name=>({
    name,orders:active.filter(o=>o.waiting_on===name)
      .sort((a,b)=>(b.days_waiting||0)-(a.days_waiting||0)||prioritySort_(a,b))
  })).filter(group=>group.orders.length);
  return {
    meta:{ title:'Custom Orders Health Board',timezone:BOARD_TZ,last_sync:lastSync,
      latest_attempt:latest?latest.started_at:'',latest_result:latest?latest.result:'not configured',
      latest_error:latest&&latest.result==='error'?latest.error_text:'',
      stale:syncAgeHours===null||syncAgeHours>staleHrs,stale_hours:staleHrs,
      source:'ClickUp, New Custom Orders',data_is_live:Boolean(lastSync) },
    counts,pipeline,my_move:myMove,chase,orders:active.sort(prioritySort_),
    closeout:closeout.sort(prioritySort_),
    mold_tracker:{
      list_id:'901329093756', name:'Mold & Sample Tracker',
      counts:{active:moldActive.length,red:moldActive.filter(o=>o.health==='red').length,
        amber:moldActive.filter(o=>o.health==='amber').length,
        green:moldActive.filter(o=>o.health==='green').length,
        complete:moldOrders.length-moldActive.length},
      orders:moldActive.slice().sort(prioritySort_)
    },
    parked:parked.sort(prioritySort_),history:buildHistory_(rows,changes)
  };
}
function makeChanges_(oldRows,newRows,stamp) {
  const prev = Object.fromEntries(oldRows.map(r=>[r.task_id,r]));
  const changed=[];
  for(const next of newRows){
    const older=prev[next.task_id];
    for(const field of ['status','waiting_on','payment_status','due_date','delivered_on','issue_type']) {
      const from=older ? String(older[field]||'') : '(baseline)';
      const to=String(next[field]||'');
      if(!older || from!==to) changed.push({detected_at:stamp,task_id:next.task_id,
        field,old_value:from,new_value:to});
    }
  }
  return changed;
}
const CONFIG = Object.fromEntries(CONFIG_DEFAULTS.map(([key, value])=>[key,value]));
module.exports={ BOARD_LIST_ID,BOARD_FIELD_IDS, CONFIG, configNumber_, dayISO_,
  dateTimeISO_, clickUpDateISO_, easternToday_, daysBetween_, getStage_, scoreOrder_,prioritySort_,
  normalizeTask_, makeChanges_, assembleBoard_,buildHistory_};
