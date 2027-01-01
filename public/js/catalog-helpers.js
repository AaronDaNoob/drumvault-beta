/**
 * DrumVault Catalog Helpers - Pure functions for filtering, sorting, and validation
 */

export function filterKits(kits, { query = '', tag = 'All', producer = '', price = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const t = String(tag || 'All').trim().toLowerCase();
  const p = String(producer || '').trim().toLowerCase();
  const pr = String(price || 'all').trim().toLowerCase();

  return (kits || []).filter(k => {
    if (!k) return false;

    // Query match (title, producer, desc, type)
    if (q) {
      const matchTitle = String(k.title || '').toLowerCase().includes(q);
      const matchProducer = String(k.producer || k.username || '').toLowerCase().includes(q);
      const matchDesc = String(k.desc || k.description || '').toLowerCase().includes(q);
      const matchType = String(k.type || '').toLowerCase().includes(q);
      if (!matchTitle && !matchProducer && !matchDesc && !matchType) return false;
    }

    // Tag / Category match
    if (t && t !== 'all') {
      if (t === 'free') {
        if (k.price !== 'FREE' && Number(k.rawPrice || k.price || 0) > 0) return false;
      } else if (t === 'paid') {
        if (k.price === 'FREE' || Number(k.rawPrice || k.price || 0) <= 0) return false;
      } else {
        const kitType = String(k.type || '').trim().toLowerCase();
        const tags = (k.genre_tags || k.tags || []).map(x => String(x).trim().toLowerCase());
        if (kitType !== t && !tags.includes(t)) return false;
      }
    }

    // Producer match
    if (p) {
      const prodName = String(k.producer || '').toLowerCase();
      const userName = String(k.username || '').toLowerCase();
      if (prodName !== p && userName !== p) return false;
    }

    // Price filter dropdown
    if (pr && pr !== 'all') {
      const isFree = k.price === 'FREE' || Number(k.rawPrice || k.price || 0) === 0;
      if (pr === 'free' && !isFree) return false;
      if (pr === 'paid' && isFree) return false;
    }

    return true;
  });
}

export function sortKits(kits, sortBy = 'newest') {
  const list = [...(kits || [])];
  const count = v => {
    if (typeof v === 'number') return v;
    const m = String(v || '').trim().match(/^([\d.]+)\s*([km])?$/i);
    return m ? Number(m[1]) * (m[2]?.toLowerCase() === 'm' ? 1e6 : m[2]?.toLowerCase() === 'k' ? 1e3 : 1) : 0;
  };

  switch (sortBy) {
    case 'downloads':
      return list.sort((a, b) => count(b.downloads) - count(a.downloads));
    case 'likes':
      return list.sort((a, b) => count(b.likes) - count(a.likes));
    case 'price-asc':
      return list.sort((a, b) => (Number(a.rawPrice || a.price || 0) - Number(b.rawPrice || b.price || 0)));
    case 'price-desc':
      return list.sort((a, b) => (Number(b.rawPrice || b.price || 0) - Number(a.rawPrice || a.price || 0)));
    case 'newest':
    default:
      return list.sort((a, b) => (Number(b.createdAt || 0) - Number(a.createdAt || 0)));
  }
}

export function validateKitUpload({ title, price, archiveFile, coverFile, demoFiles = [] } = {}) {
  const errors = [];

  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    errors.push('Kit title is required.');
  } else if (cleanTitle.length > 100) {
    errors.push('Kit title must be under 100 characters.');
  }

  const p = Number(price);
  if (Number.isNaN(p) || p < 0) {
    errors.push('Price must be a valid non-negative number.');
  }

  if (coverFile) {
    const name = String(coverFile.name || '').toLowerCase();
    const size = Number(coverFile.size || 0);
    const validExts = ['.png', '.jpg', '.jpeg', '.webp'];
    const hasValidExt = validExts.some(ext => name.endsWith(ext));
    if (!hasValidExt) {
      errors.push('Cover image must be PNG, JPG, or WebP.');
    }
    if (size > 5 * 1024 * 1024) {
      errors.push('Cover image must be under 5 MB.');
    }
  }

  if (archiveFile) {
    const name = String(archiveFile.name || '').toLowerCase();
    const size = Number(archiveFile.size || 0);
    if (!name.endsWith('.zip')) {
      errors.push('Soundkit archive must be a .zip file.');
    }
    if (size > 50 * 1024 * 1024) {
      errors.push('Soundkit archive must be under 50 MB.');
    }
  }

  if (Array.isArray(demoFiles)) {
    for (const demo of demoFiles) {
      const name = String(demo.name || '').toLowerCase();
      const size = Number(demo.size || 0);
      const validAudioExts = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
      const hasValidExt = validAudioExts.some(ext => name.endsWith(ext));
      if (!hasValidExt) {
        errors.push('Demo preview tracks must be MP3, WAV, M4A, AAC, OGG, or FLAC.');
      }
      if (size > 25 * 1024 * 1024) {
        errors.push('Demo track must be under 25 MB.');
      }
    }
    if (demoFiles.length > 3) {
      errors.push('Maximum 3 demo preview tracks allowed per kit.');
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
