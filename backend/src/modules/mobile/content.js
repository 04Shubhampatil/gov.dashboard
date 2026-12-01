const db = require('../../config/db');
const { photoUrl, toSabha, labelOf, SABHA_TYPES } = require('./shared');

/**
 * Home-screen content of the mobile app (citizen + guest): banners, places to visit,
 * upcoming sabhas (events) and the "latest update" ticker. Managed on the website page
 * "ॲप बॅनर व पर्यटन स्थळे" (modules/egram/mobileContent.js).
 */

/** `imageUrl` follows the other upload URLs (/api/v1/uploads/<file>); `imageFullUrl` adds this server's origin. */
const originOf = (req) => (req ? `${req.protocol}://${req.get('host')}` : '');
const imageUrls = (file, req) => {
  const url = photoUrl(file);
  return { imageUrl: url, imageFullUrl: url && req ? `${originOf(req)}${url}` : url };
};

const toBanner = (b, req) => ({
  id: b.id,
  title: b.title,
  description: b.description,
  ...imageUrls(b.image_file, req),
  sortOrder: b.sort_order,
  isActive: Boolean(b.is_active),
  createdAt: b.created_at,
  updatedAt: b.updated_at,
});

const toPlace = (p, req) => ({
  id: p.id,
  name: p.name,
  nameEn: p.name_en,
  category: p.category,
  description: p.description,
  ...imageUrls(p.image_file, req),
  sortOrder: p.sort_order,
  isActive: Boolean(p.is_active),
  createdAt: p.created_at,
  updatedAt: p.updated_at,
});

const activeOf = (table, gpId) => db(table).where({ grampanchayat_id: gpId, is_active: 1 }).orderBy('sort_order').orderBy('id');
const activeBanners = async (gpId, req) => (await activeOf('mobile_banners', gpId)).map((b) => toBanner(b, req));
const activePlaces = async (gpId, req) => (await activeOf('mobile_places', gpId)).map((p) => toPlace(p, req));

/** Agenda text → list: a JSON array, else one item per non-empty line (the old app's parseAgenda). */
function agendaList(text) {
  if (!text || !String(text).trim()) return [];
  try {
    const v = JSON.parse(text);
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  } catch {
    /* plain text */
  }
  return String(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim())
    .filter(Boolean);
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dmy = (iso) => (iso ? iso.split('-').reverse().join('-') : '');

/** Scheduled sabhas from today on, soonest first. */
async function upcomingSabhas(gpId, limit = 10) {
  const rows = await db('sabhas').where({ grampanchayat_id: gpId, status: 'scheduled' }).where('sabha_date', '>=', todayIso()).orderBy('sabha_date').orderBy('sabha_time').orderBy('id').limit(limit);
  return rows.map((s) => {
    const x = toSabha(s);
    return { id: x.id, type: x.type, typeLabel: x.typeLabel, title: x.title, date: x.date, time: x.time, venue: x.venue, agenda: agendaList(s.agenda), agendaText: s.agenda || null };
  });
}

/** "Latest update" line: today's / next sabha plus the newest active notice, in Marathi. */
async function ticker(gpId, events) {
  const list = events || (await upcomingSabhas(gpId, 1));
  const next = list[0] || null;
  const notice = await db('gp_notices').where({ grampanchayat_id: gpId, is_active: 1 }).orderBy('id', 'desc').first('id', 'title');
  const today = todayIso();
  const hasActiveSabha = Boolean(next && next.date === today);
  const parts = [];
  const partsEn = [];
  if (next) {
    const type = next.typeLabel || labelOf(SABHA_TYPES, next.type);
    const at = [next.time ? `${next.time} वाजता` : null, next.venue ? `${next.venue} येथे` : null].filter(Boolean).join(' ');
    parts.push(hasActiveSabha ? `आज ${at ? `${at} ` : ''}${type} — विषय: ${next.title}` : `${type} दि. ${dmy(next.date)} रोजी ${at ? `${at} ` : ''}होणार आहे — विषय: ${next.title}`);
    partsEn.push(`${hasActiveSabha ? 'Today' : `On ${dmy(next.date)}`}${next.time ? ` at ${next.time}` : ''}${next.venue ? `, ${next.venue}` : ''}: ${next.title}`);
  }
  if (notice) {
    parts.push(`सूचना: ${notice.title}`);
    partsEn.push(`Notice: ${notice.title}`);
  }
  return {
    text: parts.length ? parts.join(' | ') : null,
    textEn: partsEn.length ? partsEn.join(' | ') : null,
    hasActiveSabha,
    sabhaId: next?.id ?? null,
    noticeId: notice?.id ?? null,
  };
}

/** Village name + location + profile figures for the home-screen card (null figures when no profile). */
async function gpOverview(gpId, gp) {
  const p = await db('gp_profiles').where('grampanchayat_id', gpId).first('population_male', 'population_female', 'households', 'area_sq_km');
  const male = p?.population_male ?? null;
  const female = p?.population_female ?? null;
  return {
    id: gp.id,
    nameMr: gp.nameMr,
    nameEn: gp.nameEn,
    lgdCode: gp.lgdCode,
    blockMr: gp.blockMr,
    blockEn: gp.blockEn,
    districtMr: gp.districtMr,
    districtEn: gp.districtEn,
    stats: {
      population: male === null && female === null ? null : (male || 0) + (female || 0),
      populationMale: male,
      populationFemale: female,
      households: p?.households ?? null,
      areaSqKm: p?.area_sq_km === null || p?.area_sq_km === undefined ? null : Number(p.area_sq_km),
    },
  };
}

/** Everything the home screen needs besides the citizen's own numbers. */
async function homeContent(gpId, req) {
  const [banners, places, events] = await Promise.all([activeBanners(gpId, req), activePlaces(gpId, req), upcomingSabhas(gpId)]);
  return { banners, places, events, ticker: await ticker(gpId, events) };
}

module.exports = { toBanner, toPlace, activeBanners, activePlaces, agendaList, upcomingSabhas, ticker, gpOverview, homeContent };
