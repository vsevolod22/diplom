export const resolveQueryData = <QueryData, Data>(
  queryData: QueryData,
  select?: (data: QueryData) => Data,
): Data => {
  if (select) {
    return select(queryData);
  }

  return queryData as unknown as Data;
};
