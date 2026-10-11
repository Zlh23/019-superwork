export function normalizeReviewDomain(domain:string, environment:string) {
  if (environment.replace(/\s*ENV$/i, "").trim().toLowerCase()!=="ui") return domain;
  return domain==="Annotation" ? "Review" : domain;
}
