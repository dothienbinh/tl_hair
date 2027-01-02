/** Date a lead entered the CRM: createdAt, then an import timestamp, then the ObjectId time. */
export function leadSeenAtExpression() {
  return {
    $ifNull: [
      '$createdAt',
      {
        $ifNull: [
          '$importedAt',
          { $ifNull: ['$firstSeenAt', { $toDate: '$_id' }] },
        ],
      },
    ],
  };
}
