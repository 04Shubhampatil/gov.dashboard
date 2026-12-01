import { useEffect, useState } from 'react';
import { geoApi } from '../api/geo';

export const geoOption = (x) => ({ value: x.id, label: x.nameMr ? `${x.nameMr} · ${x.nameEn}` : x.nameEn, raw: x });

/** Loads Division → District → Block option lists for the selected ids. */
export default function useGeo(divisionId, districtId) {
  const [divisions, setDivisions] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [loading, setLoading] = useState({ divisions: true, districts: false, blocks: false });

  useEffect(() => {
    geoApi
      .divisions()
      .then((d) => setDivisions(d.map(geoOption)))
      .catch(() => setDivisions([]))
      .finally(() => setLoading((l) => ({ ...l, divisions: false })));
  }, []);

  useEffect(() => {
    if (!divisionId) {
      setDistricts([]);
      return;
    }
    setLoading((l) => ({ ...l, districts: true }));
    geoApi
      .districts(divisionId)
      .then((d) => setDistricts(d.map(geoOption)))
      .catch(() => setDistricts([]))
      .finally(() => setLoading((l) => ({ ...l, districts: false })));
  }, [divisionId]);

  useEffect(() => {
    if (!districtId) {
      setBlocks([]);
      return;
    }
    setLoading((l) => ({ ...l, blocks: true }));
    geoApi
      .blocks(districtId)
      .then((d) => setBlocks(d.map(geoOption)))
      .catch(() => setBlocks([]))
      .finally(() => setLoading((l) => ({ ...l, blocks: false })));
  }, [districtId]);

  return { divisions, districts, blocks, loading };
}
