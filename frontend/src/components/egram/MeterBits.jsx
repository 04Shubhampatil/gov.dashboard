import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { egramApi } from '../../api/egram';
import { dmy, esc, gpHead, printDocument, rs } from '../../utils/egramPrint';
import { showApiError } from '../../utils/notify';
import { IconButton } from '../ui';

/** Under a meter bill / receipt form: the last reading and what is due on the chosen meter. */
export function MeterNote({ gpId, meterId, editing }) {
  const [m, setM] = useState(null);
  useEffect(() => {
    let live = true;
    setM(null);
    egramApi.waterMeter(gpId).state(meterId).then((d) => live && setM(d)).catch(() => {});
    return () => { live = false; };
  }, [gpId, meterId]);
  if (!m) return null;
  return (
    <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 sm:col-span-2">
      {editing ? 'शेवटची रिडींग' : 'मागील रिडींग'}: <b>{m.previousReading}</b> ({dmy(m.previousDate)}) · दर <b>{rs(m.rate)}</b>/युनिट · सध्याची बाकी <b>{rs(m.due)}</b>
    </p>
  );
}

function meterBillHtml(b) {
  const row = (k, v) => `<tr><td>${esc(k)}</td><td class="n">${esc(v)}</td></tr>`;
  return `<div class="doc">${gpHead(b.gp, 'पाणीपट्टी बिल (मीटर)', `बिल क्र. ${b.billNo} · दिनांक ${dmy(b.readingDate)}`)}
    <div class="meta"><span>नळ धारक: <b>${esc(b.meter.holder)}</b></span><span>नळ क्र.: <b>${esc(b.meter.connectionNo)}</b></span><span>मीटर क्र.: <b>${esc(b.meter.meterNo)}</b></span><span>मालमत्ता क्र.: <b>${esc(b.meter.propertyNo)}</b></span><span>वॉर्ड: <b>${esc(b.meter.ward)}</b></span><span>प्रकार: <b>${esc(b.meter.use)}</b></span></div>
    <table><tbody>
      ${row(`मागील रिडींग (${dmy(b.previousDate)})`, b.previousReading)}${row(`चालू रिडींग (${dmy(b.readingDate)})`, b.currentReading)}${row('वापरलेले युनिट', b.units)}
      ${row(`पाणी आकार (₹${b.rate} प्रति युनिट)`, rs(b.waterCharge))}${b.penalty ? row('दंड / नोटीस फी', rs(b.penalty)) : ''}${b.discount ? row('सूट (−)', rs(b.discount)) : ''}
      <tr class="tot"><td>या बिलाची रक्कम</td><td class="n">${rs(b.total)}</td></tr>${row('मागील बाकी', rs(b.previousDue))}
      <tr class="tot"><td>एकूण देय रक्कम</td><td class="n">${rs(b.payable)}</td></tr></tbody></table>
    <p class="note">वरील रक्कम ग्रामपंचायत कार्यालयात भरून पावती घ्यावी.</p>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span></span><span>ग्रामसेवक / सचिव</span></div></div>`;
}

export function PrintMeterBill({ gpId, id }) {
  const print = async () => {
    try {
      printDocument('पाणीपट्टी बिल', meterBillHtml(await egramApi.waterMeter(gpId).bill(id)));
    } catch (e) {
      showApiError(e);
    }
  };
  return <IconButton icon={Printer} label="बिल छापा" tone="brand" onClick={print} />;
}
