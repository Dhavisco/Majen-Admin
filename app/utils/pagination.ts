export type PaginationPage = number | "...";

export const getPaginationPages = (
  currentPage: number,
  totalPages: number,
): PaginationPage[] => {
  const pages: PaginationPage[] = [];

  if (totalPages <= 7) {
    return Array.from(
      { length: totalPages },
      (_, index) => index + 1,
    );
  }

  pages.push(1);

  if (currentPage > 4) {
    pages.push("...");
  }

  const start = Math.max(2, currentPage - 2);
  const end = Math.min(
    totalPages - 1,
    currentPage + 2,
  );

  for (let page = start; page <= end; page++) {
    pages.push(page);
  }

  if (currentPage < totalPages - 3) {
    pages.push("...");
  }

  pages.push(totalPages);

  return pages;
};

export const getPaginationRange = (
  currentPage: number,
  perPage: number,
  totalCount: number,
) => {
  const start = (currentPage - 1) * perPage + 1;
  const end = Math.min(
    currentPage * perPage,
    totalCount,
  );

  return { start, end };
};