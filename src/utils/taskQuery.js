const VALID_STATUSES = ["pending", "done"];

const parseTaskQuery = (query) => {
  const { page: rawPage, limit: rawLimit, status } = query || {};

  let page = 1;
  if (rawPage !== undefined) {
    if (typeof rawPage !== "string" || !/^\d+$/.test(rawPage) || Number(rawPage) < 1) {
      return { error: "Page must be a positive integer" };
    }
    page = Number(rawPage);
  }

  let limit = 20;
  if (rawLimit !== undefined) {
    if (
      typeof rawLimit !== "string" ||
      !/^\d+$/.test(rawLimit) ||
      Number(rawLimit) < 1 ||
      Number(rawLimit) > 100
    ) {
      return { error: "Limit must be an integer between 1 and 100" };
    }
    limit = Number(rawLimit);
  }

  const filter = {};
  if (status !== undefined) {
    if (!VALID_STATUSES.includes(status)) {
      return { error: "Status must be pending or done" };
    }
    filter.status = status;
  }

  return { page, limit, filter };
};

module.exports = { parseTaskQuery, VALID_STATUSES };
