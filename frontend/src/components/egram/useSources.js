import { useEffect, useState } from 'react';
import { egramApi } from '../../api/egram';
import { mastersApi } from '../../api/masters';
import { financialYearsApi } from '../../api/financialYears';

/** Loads the dropdown sources a master's fields need (periods, milkat types, years, part types). */
export default function useSources(gpId, names) {
  const [src, setSrc] = useState({});
  const key = names.join(',');
  useEffect(() => {
    if (!gpId || !names.length) return undefined;
    let cancelled = false;
    const loaders = {
      periods: () => egramApi.master(gpId, 'periods').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      milkatTypes: () => mastersApi.options('milkat-type').then((l) => l.map((m) => ({ value: m.id, label: m.name, minRate: m.minRate, maxRate: m.maxRate, constructionRate: m.constructionRate }))),
      financialYears: () => financialYearsApi.options().then((l) => l.map((f) => ({ value: f.id, label: f.label }))),
      partTypes: () => mastersApi.options('readyreckoner-part-type').then((l) => l.map((m) => ({ value: m.id, label: m.name }))),
      funds: () => mastersApi.options('fund-name').then((l) => l.map((m) => ({ value: m.id, label: m.name }))),
      n11Types: () => egramApi.master(gpId, 'n11-types').options().then((l) => l.map((t) => ({ value: t.id, label: t.label }))),
      persons: () => egramApi.master(gpId, 'persons').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      banks: () => egramApi.master(gpId, 'banks').options().then((l) => l.map((b) => ({ value: b.id, label: b.label }))),
      chequeBooks: () => egramApi.master(gpId, 'cheque-books').options().then((l) => l.map((b) => ({ value: b.id, label: b.label }))),
      taxTypes: () => mastersApi.options('tax-type').then((l) => l.map((m) => ({ value: m.id, label: m.name }))),
      items: () => egramApi.master(gpId, 'items').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n17Loans: () => egramApi.master(gpId, 'n17-loans').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n16Stock: () => egramApi.master(gpId, 'n16-stock').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n16Vouchers: () => egramApi.n16(gpId).vouchers().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n15Stock: () => egramApi.master(gpId, 'n15-stock').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n13Posts: () => egramApi.master(gpId, 'n13-posts').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n13Employees: () => egramApi.master(gpId, 'n13-employees').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      roads: () => egramApi.master(gpId, 'roads').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n17Advances: () => egramApi.master(gpId, 'n17-advances').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n33Types: () => egramApi.master(gpId, 'n33-types').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n33Trees: () => egramApi.master(gpId, 'n33-trees').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n31Modes: () => egramApi.master(gpId, 'n31-modes').options().then((l) => l.map((p) => ({ value: p.id, label: p.label, basis: p.basis }))),
      n31KmModes: () => egramApi.master(gpId, 'n31-modes').options().then((l) => l.filter((p) => p.basis === 'km').map((p) => ({ value: p.id, label: p.label, basis: p.basis }))),
      n31Reasons: () => egramApi.master(gpId, 'n31-reasons').options().then((l) => l.map((p) => ({ value: p.id, label: p.label, basis: p.basis }))),
      n31Members: () => egramApi.master(gpId, 'n31-members').options().then((l) => l.map((p) => ({ value: p.id, label: p.label, basis: p.basis }))),
      n27Audits: () => egramApi.master(gpId, 'n27-audits').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n25Types: () => egramApi.master(gpId, 'n25-types').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n24Lands: () => egramApi.master(gpId, 'n24-lands').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n23Roads: () => egramApi.master(gpId, 'n23-roads').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n22Assets: () => egramApi.master(gpId, 'n22-assets').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      wards: () => egramApi.master(gpId, 'wards').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      properties: () => egramApi.changes(gpId).propertyOptions().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      gpCommittees: () => egramApi.master(gpId, 'gp-committees').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      meterRates: () => egramApi.master(gpId, 'meter-rates').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      meters: () => egramApi.master(gpId, 'meters').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n20Works: () => egramApi.master(gpId, 'n20-works').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      n20Contractors: () => egramApi.master(gpId, 'n20-contractors').options().then((l) => l.map((p) => ({ value: p.id, label: p.label }))),
      kharchAccounts: () => mastersApi.options('up-lekhashirsh', { transactionType: 'kharch' }).then((l) => l.map((m) => ({ value: m.id, label: m.accountHeadNo ? `${m.name} (${m.accountHeadNo})` : m.name }))),
      jamaAccounts: () => mastersApi.options('up-lekhashirsh', { transactionType: 'jama' }).then((l) => l.map((m) => ({ value: m.id, label: m.accountHeadNo ? `${m.name} (${m.accountHeadNo})` : m.name }))),
    };
    Promise.all(names.map((n) => loaders[n]().then((v) => [n, v]).catch(() => [n, []]))).then((pairs) => !cancelled && setSrc(Object.fromEntries(pairs)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpId, key]);
  return src;
}
