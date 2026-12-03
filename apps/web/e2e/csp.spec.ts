import { expect, test } from "@playwright/test";

test("serves the static page with an enforced CSP", async ({ page, request }) => {
  const response = await page.goto("/sign-in/");
  const policy = response?.headers()["content-security-policy"];
  const scripts = policy?.split("; ").find((directive) => directive.startsWith("script-src "));
  expect(scripts).toMatch(/^script-src 'self'( 'sha256-[A-Za-z0-9+/]+=')+$/);
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("base-uri 'none'");
  expect(policy).toContain("object-src 'none'");

  await page.evaluate(() => {
    document.addEventListener(
      "securitypolicyviolation",
      (event) => {
        document.documentElement.dataset.cspViolation = event.effectiveDirective;
      },
      { once: true },
    );
    const script = document.createElement("script");
    script.textContent = "document.documentElement.dataset.unsignedScript = 'ran';";
    document.body.append(script);
  });
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-csp-violation", "script-src-elem");
  await expect(html).not.toHaveAttribute("data-unsigned-script");

  const missing = await request.get("/missing-page-for-csp-test/");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(missing.headers()["content-security-policy"]).not.toBe(policy);
});
