export function marketGroupName(groups, key) {
  const group = (groups || []).find((row) => row.key === key);
  return String(group?.name || '').trim() || `Nhóm ${key}`;
}

export function marketTableButtonLabel(group, product, groups) {
  if (group.table === 1) {
    const exists = (groups || []).some((row) => row.key === 'A');
    return `${exists ? marketGroupName(groups, 'A') : 'Nhóm A (không còn)'} Bulk`;
  }
  if (group.table === 3) {
    const exists = (groups || []).some((row) => row.key === 'B');
    return `${exists ? marketGroupName(groups, 'B') : 'Nhóm B (không còn)'} Weft`;
  }
  const tableProduct = String(product || '').replace(/^closure_(\d+)x(\d+)$/, 'Closure $1 × $2').replace(/^frontal_(\d+)x(\d+)$/, 'Frontal $1 × $2').replace(/^closure$/, 'Closure').replace(/^frontal$/, 'Frontal').replace(/^bulk$/, 'Bulk').replace(/^weft$/, 'Weft');
  return `Bảng ${group.table} · ${tableProduct}`;
}

export function orderMarketPriceGroups(groups) {
  const order = { 1: 0, 3: 1, 2: 2 };
  return [...groups].sort((a, b) => order[a.table] - order[b.table]);
}

export function reuseQuoteGrade(item, marketKey) {
  if (marketKey === 'A' && [1, 3].includes(Number(item.table)) && item.grade === 'Double Drawn') {
    return { ...item, grade: 'Super Double', gradeChangeNotice: 'Thị trường A chỉ dùng Super Double; đã đổi hạng từ Double Drawn' };
  }
  return item;
}
