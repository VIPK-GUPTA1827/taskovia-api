const VALID_STATUSES = ["pending", "done"];

const parseTaskQuery = (query) => {
  const { page: rawPage, limit: rawLimit, status } = query || {};

  let page = 1;
  if (rawPage !== undefined) {
    const parsedPage = Number(rawPage);
    if (
      typeof rawPage !== "string" ||
      !/^\d+$/.test(rawPage) ||
      !Number.isSafeInteger(parsedPage) ||
      parsedPage < 1
    ) {
      return { error: "Page must be a positive safe integer" };
    }
    page = parsedPage;
  }

  let limit = 20;
  if (rawLimit !== undefined) {
    const parsedLimit = Number(rawLimit);
    if (
      typeof rawLimit !== "string" ||
      !/^\d+$/.test(rawLimit) ||
      !Number.isSafeInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > 100
    ) {
      return { error: "Limit must be an integer between 1 and 100" };
    }
    limit = parsedLimit;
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
