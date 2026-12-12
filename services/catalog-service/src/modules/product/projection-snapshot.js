const projectionRoot = {
  product: 'products',
  category: 'categories',
  'attribute-value': 'values',
};
const assignmentFields = { attributeTypeId: true, attributeValueId: true, scope: true, cardinality: true };
const typeFields = { id: true, code: true, displayName: true, scope: true, cardinality: true };
const valueFields = {
  id: true, attributeTypeId: true, code: true, displayName: true, aliases: true, isActive: true,
  scope: true, cardinality: true, domainEntityId: true, domainKgVersion: true,
};

function emptyCatalog() {
  return { categories: [], products: [], variants: [], types: [], values: [],
    product_assignments: [], variant_assignments: [] };
}

async function productRows(tx, id, catalog) {
  const row = await tx.product.findUnique({
    where: { id },
    select: {
      id: true, name: true, categoryId: true, isActive: true, category: { select: { id: true, name: true } },
      attributeAssignments: { select: assignmentFields },
      variants: { select: {
        id: true, productId: true, variantName: true, attributeAssignments: { select: assignmentFields },
      } },
    },
  });
  if (!row) return;
  const { category, attributeAssignments, variants, ...product } = row;
  catalog.products.push(product);
  catalog.categories.push(category);
  catalog.product_assignments = attributeAssignments.map(assignment => ({ ownerId: id, ...assignment }));
  for (const { attributeAssignments: assignments, ...variant } of variants) {
    catalog.variants.push(variant);
    catalog.variant_assignments.push(...assignments.map(assignment => ({ ownerId: variant.id, ...assignment })));
  }
  const valueIds = [...new Set(catalog.product_assignments.concat(catalog.variant_assignments)
    .map(row => row.attributeValueId))];
  if (valueIds.length) {
    catalog.values = await tx.attributeValue.findMany({ where: { id: { in: valueIds } }, select: valueFields });
    const typeIds = [...new Set(catalog.values.map(row => row.attributeTypeId))];
    catalog.types = await tx.attributeType.findMany({ where: { id: { in: typeIds } }, select: typeFields });
  }
}

function projectionSnapshot(prisma, kind, id) {
  const aggregateId = kind === 'product' ? id : 'catalog:' + kind + ':' + id;
  return prisma.$transaction(async tx => {
    const { _max } = await tx.outboxEvent.aggregate({
      where: { aggregateType: 'PRODUCT', aggregateId,
        eventType: { in: ['PRODUCT_CHANGED', 'PRODUCT_REMOVED'] } },
      _max: { aggregateVersion: true },
    });
    const version = _max.aggregateVersion ?? 0n;
    const catalog = emptyCatalog();
    if (kind === 'product') {
      await productRows(tx, id, catalog);
    } else if (kind === 'category') {
      const row = await tx.category.findUnique({ where: { id }, select: { id: true, name: true } });
      if (row) catalog.categories.push(row);
    } else {
      const row = await tx.attributeValue.findUnique({
        where: { id }, select: { ...valueFields, attributeType: { select: typeFields } },
      });
      if (row) {
        const { attributeType, ...value } = row;
        catalog.values.push(value);
        catalog.types.push(attributeType);
      }
    }
    const exists = catalog[projectionRoot[kind]].length > 0;
    return { kind, id, version: version.toString(), deleted: !exists && version > 0n, catalog };
  }, { isolationLevel: 'RepeatableRead' });
}

module.exports = { projectionSnapshot };
