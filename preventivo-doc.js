/* Studio Longobardi · documento del preventivo (Allegato A).
   Usato dall'area staff (/preventivi) e dalla pagina di firma del cliente (/firma):
   il cliente vede e firma esattamente lo stesso documento. */
(function(){
"use strict";
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function n(v){if(typeof v==='number')return v;var x=parseFloat(String(v==null?'':v).replace(/\./g,'').replace(',','.'));return isFinite(x)?x:0}
function eur(v){return (Math.round(v*100)/100).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:'always'})+' €'}
function dIt(s){if(!s)return '';var p=String(s).slice(0,10).split('-');return p[2]+'/'+p[1]+'/'+p[0]}
/* sezioni del documento, come nell'accordo economico dello studio */
var SEZ=[['contabile','Servizi contabili','Tenuta contabilità (ordinaria / semplificata). Registrazione operazioni contabili e adempimenti periodici.'],
 ['fiscale','Adempimenti fiscali','Predisposizione e invio dichiarazioni fiscali.'],
 ['lavoro','Area lavoro','Gestione amministrativa del personale.'],
 ['consulenza','Consulenza',''],
 ['altri','Altri adempimenti','']];
/* Dal 16/12/2026 (condizioni.calcolo = 2) le voci "al mese" valgono 12 mesi e quelle "a semestre" 2 semestri:
   il compenso è annuale. I preventivi già inviati o firmati prima restano calcolati come allora. */
var PERIODI={mese:[12,'mesi'],semestre:[2,'semestri']};
function periodi(v,c){return c&&+c.calcolo>=2&&PERIODI[v.u]?PERIODI[v.u]:null}
function importo(v,c){if(v.testo!=null)return 0;var pe=periodi(v,c);return n(v.q)*n(v.p)*(pe?pe[0]:1)}
function conti(p){var c=p.condizioni,imp=0;
  p.voci.forEach(function(v){imp+=importo(v,c)});
  var cassa=imp*n(c.cassa)/100,iva=(imp+cassa)*n(c.iva)/100,tot=imp+cassa+iva,rit=c.ritenuta?imp*.2:0,dovuto=tot-rit,acc=dovuto*n(c.acconto)/100,nr=+c.rate||1,rata=(dovuto-acc)/nr;
  var r=function(x){return Math.round(x*100)/100};
  return{imponibile:r(imp),cassa:r(cassa),iva:r(iva),totale:r(tot),ritenuta:r(rit),dovuto:r(dovuto),acconto:r(acc),rate:nr,rata:r(rata)};
}
var RN={12:'mensili',6:'bimestrali',4:'trimestrali',2:'semestrali',1:''};
/* pagamento: scelta per ogni preventivo (i preventivi creati prima hanno solo il testo "metodo") */
var IBAN='IT53 F051 4239 910C C122 1150 618';
var PAG={bonifico:'bonifico bancario sul conto corrente intestato ad ADVANCE STP S.r.l. (Studio Longobardi), IBAN <b>'+IBAN+'</b>',
  sepa:'addebito diretto SEPA sul conto corrente del Cliente'};
var GIORNI_VALIDITA=15;
/* --- documento (stesso testo dell'accordo economico dello studio) --- */
function documento(p,assoluto){var c=p.cliente||{},k=p.condizioni,t=conti(p),img=(assoluto?'https://www.studiolongobardi.it/':'')+'img/logo-documento.png';
  var testata='<div class="testata"><img src="'+img+'" width="260" alt="Studio Longobardi"></div>';
  var h='<div class="doc">'+testata;
  var sc=p.scadenza||p.scade_il;
  h+='<p style="text-align:right;margin:0">'+(p.numero?'Preventivo n. '+esc(p.numero)+' · ':'')+'Gragnano, '+dIt(k.data)+
    (sc?'<br><b>Offerta valida fino al '+dIt(new Date(sc).toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'}))+'</b>':(p.firma?'':'<br>Offerta valida '+GIORNI_VALIDITA+' giorni dalla data di invio'))+'</p>';
  h+='<h1>ALLEGATO A</h1><h2>ACCORDO ECONOMICO – COMPENSI PROFESSIONALI</h2>';
  h+='<p>Contratto di incarico professionale tra <b>Studio Longobardi</b> (ADVANCE STP S.r.l., P.IVA 08187871218, Via Castellammare 71, 80054 Gragnano NA) e</p>';
  h+='<p><b>Cliente:</b> '+esc(c.ragione||'________________')+(c.piva?' · P.IVA/CF '+esc(c.piva):'')+(c.indirizzo?' · '+esc(c.indirizzo):'')+(c.referente?'<br><b>Referente:</b> '+esc(c.referente):'')+'</p>';
  var i=0;
  SEZ.forEach(function(s){var V=p.voci.filter(function(v){return (v.sez||'altri')===s[0]&&(v.d||'').trim()});if(!V.length)return;i++;
    h+='<h3>'+i+'. '+esc(s[1])+'</h3>'+(s[2]?'<p>'+esc(s[2])+'</p>':'');
    h+='<table><thead><tr><th>Prestazione</th><th class="r">Compenso</th></tr></thead><tbody>'+V.map(function(v){
      var pr=v.testo!=null?esc(v.testo):(v.da?'da ':'')+eur(n(v.p))+(v.u?(v.u==='cad.'?' cad.':' '+({anno:'all\'anno',semestre:'a semestre',mese:'al mese'})[v.u]):'')+(v.testo==null&&(n(v.q)!==1||periodi(v,k))?(n(v.q)!==1?' × '+String(v.q).replace('.',','):'')+(periodi(v,k)?' × '+periodi(v,k)[0]+' '+periodi(v,k)[1]:'')+' = '+eur(importo(v,k)):'');
      return '<tr><td>'+esc(v.d)+'</td><td class="r">'+pr+'</td></tr>'}).join('')+'</tbody></table>';
  });
  i++;h+='<h3>'+i+'. Compenso complessivo</h3><table class="riep"><tbody><tr><td>Imponibile</td><td class="r">'+eur(t.imponibile)+'</td></tr><tr><td>Cassa previdenziale '+esc(k.cassa)+'%</td><td class="r">'+eur(t.cassa)+'</td></tr><tr><td>IVA '+esc(k.iva)+'%</td><td class="r">'+eur(t.iva)+'</td></tr><tr class="fin"><td>Totale</td><td class="r">'+eur(t.totale)+'</td></tr>'+(t.ritenuta?'<tr><td>Ritenuta d\'acconto 20%</td><td class="r">-'+eur(t.ritenuta)+'</td></tr><tr class="fin"><td>Netto da pagare</td><td class="r">'+eur(t.dovuto)+'</td></tr>':'')+'</tbody></table>';
  var om=String(k.omaggi||'').split(/\n/).map(function(x){return x.trim()}).filter(Boolean);
  if(om.length){i++;h+='<h3>'+i+'. Omaggi dello Studio Longobardi</h3><ul style="margin:0 0 8px;padding-left:20px">'+om.map(function(x){return '<li><b>'+esc(x)+'</b></li>'}).join('')+'</ul>'}
  var met=k.pagamento&&PAG[k.pagamento]?PAG[k.pagamento]:esc((k.metodo||'').replace(/^./,function(x){return x.toLowerCase()}));
  i++;h+='<h3>'+i+'. Modalità di pagamento</h3><p>Il pagamento dei compensi professionali avverrà mediante '+met+(t.rate>1?', con periodicità '+({12:'mensile',6:'bimestrale',4:'trimestrale',2:'semestrale'})[t.rate]:', in unica soluzione')+'.</p>';
  if(n(k.acconto)>0)h+='<p>È inoltre previsto, all\'avvio della collaborazione'+(k.dal?' ('+dIt(k.dal)+')':'')+', il versamento di un acconto pari al <b>'+esc(k.acconto)+'%</b> dell\'importo complessivo concordato ('+eur(t.acconto)+'). Il restante importo sarà corrisposto '+(t.rate>1?'in '+t.rate+' rate '+RN[t.rate]+' da '+eur(t.rata):'in unica soluzione ('+eur(t.rata)+')')+' secondo le modalità sopra indicate.</p>';
  h+=k.pagamento==='bonifico'?'<p>Il Cliente si impegna a effettuare i bonifici entro le scadenze indicate.</p>':'<p>Il Cliente si impegna a garantire la disponibilità delle somme necessarie sul conto corrente alla data prevista per l\'addebito.</p>';
  i++;h+='<h3>'+i+'. Attività straordinarie</h3><p>Le attività straordinarie non comprese nel presente allegato economico saranno oggetto di <b>separato incarico e compenso</b>, da concordare tra le parti.</p>';
  i++;h+='<h3>'+i+'. Revisione del compenso</h3><p>Il compenso potrà essere oggetto di revisione in caso di:</p><ul style="margin:0 0 8px;padding-left:20px"><li>aumento del volume delle operazioni contabili</li><li>incremento del numero dei dipendenti</li><li>ampliamento dell\'attività del Cliente</li><li>introduzione di nuovi adempimenti normativi</li></ul><p>come previsto dal contratto professionale.</p>';
  if(k.dal||k.al)h+='<h3>Durata e validità del mandato</h3><p><b>Dal '+dIt(k.dal)+' al '+dIt(k.al)+'.</b></p>';
  var f=p.firma;
  h+='<div class="firme"><div>Il Cliente'+(f?'<div class="firmato"><b>Firmato elettronicamente</b> da '+esc(f.nome)+'<br>il '+esc(new Date(f.data).toLocaleString('it-IT',{timeZone:'Europe/Rome',dateStyle:'long',timeStyle:'medium'}))+'<br>con codice OTP inviato a '+esc(f.email)+'<br>IP '+esc(f.ip||'')+'<br>Impronta del documento (SHA-256):<br><code>'+esc(f.hash)+'</code></div>':'<span></span>')+'</div><div>Studio Longobardi<img class="fv" src="'+(assoluto?'https://www.studiolongobardi.it/':'')+'img/firma-vito.png" alt="Firma di Vito Longobardi"><span class="sl"></span><small class="ruolo">Vito Longobardi – Amministratore<br>ADVANCE STP S.r.l.</small></div></div>';
  h+='<div class="pie">Studio Longobardi · ADVANCE STP S.r.l. · Via Castellammare 71, 80054 Gragnano (NA) · P.IVA 08187871218 · Tel. 081 801 1388 · info@studiolongobardi.it</div>';
  if((p.relazione||'').trim()){
    h+='<div class="rel">'+testata+'<h2 style="margin-top:12px">RELAZIONE</h2>'+(c.ragione?'<p style="text-align:center;margin-top:-10px">per '+esc(c.ragione)+'</p>':'')+
      p.relazione.split(/\n{2,}/).map(function(par){return '<p>'+esc(par).replace(/\n/g,'<br>')+'</p>'}).join('')+'<div class="pie">Studio Longobardi · ADVANCE STP S.r.l. · Via Castellammare 71, 80054 Gragnano (NA) · P.IVA 08187871218</div></div>';
  }
  return h+'</div>';
}


var CSS="/* ---- documento (anteprima, PDF e Word) ---- */\n.doc{font-family:Calibri,Inter,Arial,sans-serif;color:#1d2433;font-size:13.5px;line-height:1.5;padding:0 34px 30px}\n.doc .ci{display:block;width:calc(100% + 68px);margin:0 -34px 10px}\n.doc .testata{padding:22px 0 12px;margin:0 0 12px;border-bottom:2px solid #C9A35B}\n.doc .testata img{display:block;width:260px;max-width:60%;height:auto}\n.doc h1{font:800 17px Montserrat,Arial,sans-serif;text-align:center;margin:12px 0 2px;color:#0F2C5C}\n.doc h2{font:800 15px Montserrat,Arial,sans-serif;text-align:center;margin:0 0 16px;color:#0F2C5C}\n.doc h3{font:800 13.5px Arial,sans-serif;margin:18px 0 6px;color:#0F2C5C;text-transform:uppercase;break-after:avoid;page-break-after:avoid}\n.doc p{margin:0 0 8px}\n.doc table{width:100%;border-collapse:collapse;margin:6px 0 10px}\n.doc th,.doc td{border:1px solid #9aa6bb;padding:5px 8px;text-align:left;vertical-align:top}\n.doc th{background:#EEF2F8}\n.doc td.r,.doc th.r{text-align:right;white-space:nowrap}\n.doc .riep td{border:0;border-bottom:1px solid #d5dbe6;padding:4px 8px}\n.doc .riep tr.fin td{font-weight:800;border-bottom:2px solid #0F2C5C}\n.doc .firme{display:flex;justify-content:space-between;gap:40px;margin-top:34px}\n.doc .firme div{flex:1}.doc .firme span{display:block;border-bottom:1px solid #1d2433;height:40px}\n.doc .rel{page-break-before:always;break-before:page}\n.doc .pie{margin-top:26px;padding-top:8px;border-top:1px solid #c9d3e3;font-size:11px;color:#5e6b85;text-align:center}\n.doc .firmato{border:2px solid #2E7D55;background:#F2FAF5;padding:10px 12px;font-size:12px;line-height:1.45;color:#1d2433;margin-top:6px}.doc .firmato b{color:#2E7D55}\n.doc .fv{display:block;width:230px;max-width:100%;height:auto;margin:6px 0 -10px}.doc .firme span.sl{height:4px}.doc .ruolo{display:block;font-size:12px;margin-top:4px;color:#1d2433}\n.doc .firmato code{font-size:10.5px;word-break:break-all}\n";
if(!document.getElementById('sl-doc-css')){var st=document.createElement('style');st.id='sl-doc-css';st.textContent=CSS;document.head.appendChild(st)}
window.SLDoc={documento:documento,conti:conti,importo:importo,SEZ:SEZ,RN:RN,PAG:PAG,IBAN:IBAN,GIORNI_VALIDITA:GIORNI_VALIDITA,CSS:CSS,esc:esc,n:n,eur:eur,dIt:dIt};
})();
