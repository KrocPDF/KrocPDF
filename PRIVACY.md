# Privacy Policy & Data Protection Charter

**Effective Date**: September 6, 2026 (Updated January 2, 2027)  
**Product**: KrocPDF ([krocpdf.app](https://krocpdf.app) / [jpg-to-pdf-zeta.vercel.app](https://jpg-to-pdf-zeta.vercel.app))  
**Repository**: [github.com/KrocPDF/KrocPDF](https://github.com/KrocPDF/KrocPDF)

---

## 1. Our Core Privacy Guarantee

KrocPDF was created to provide a genuinely private alternative to document converters that quietly upload user files or sell metadata.

- **0 Bytes Uploaded in Local Mode (Default)**: All tools run locally inside your browser using client-side JavaScript, HTML5 Canvas, and Web Workers (`pdf-lib`, `pdfjs-dist`, `fflate`). Large phone photos are processed or downscaled directly on your device and never automatically switched to a server.
- **Explicit Opt-In Server Processing**: Server upload is never triggered automatically. It only runs if you explicitly choose "Upload to server" and check the upload confirmation box. Uploaded files are transferred via short-lived presigned URLs and automatically purged via object storage lifecycle rules within **24 hours** (or immediately when deleted via the UI).

---

## 2. How Your Data Is Handled

### 2.1 Files & Document Processing
1. **Local Processing (Default)**: Files dropped into the conversion widget are loaded into your browser's private memory sandbox. No file names, sizes, or contents leave your computer.
2. **Optional Server Processing (Opt-In)**:
   - Your browser requests a short-lived presigned S3/R2 `PUT` URL from the NestJS API gateway (`backend-api`).
   - Your document is uploaded directly to temporary object storage and processed by an isolated stateless worker (`worker-service`).
   - All temporary upload buffers and generated outputs are automatically purged via R2/S3 bucket lifecycle policies within **24 hours** (or immediately via the UI `Delete Now` button).

### 2.2 Analytics & Logs
- **No Cookies & No File Data Collected**: KrocPDF uses cookie-free Vercel Web Analytics to record aggregate page views and anonymous conversion success/failure counts (tool slug and engine choice only — never file names, file sizes, or contents).
- **Issue Reports**: Submitting `/report-issue` sends your reply email, subject, and message strictly for responding to your support request.

---

## 3. Third-Party Subprocessors (Opt-In Server Mode & Hosting)

| Provider | Role | Data Shared | Retention |
|---|---|---|---|
| **Vercel Inc.** | Frontend Edge Hosting, Cookie-free Analytics & Server Logs | Standard HTTP request headers, anonymous page/tool events, and `/report-issue` payloads (reply email, category, subject, and full message) written to application logs | Analytics: aggregate only; Application logs: retained per hosting plan configuration |
| **Cloudflare Inc.** (R2) | Temporary Object Storage (Opt-In Server Mode only) | Encrypted user document buffers | Hard purge within 24 hours |
| **Resend** | Transactional Email (Issue Reports only) | Reply email, subject, and report message | Delivery logs only |

---

## 4. Open Source Verification

KrocPDF is 100% open source under the MIT License. Anyone can inspect the client-side execution engine in [`frontend/src/lib/localConverter.ts`](./frontend/src/lib/localConverter.ts) and verify via browser DevTools that local conversions make zero upload requests.

---

## 5. Contact & Privacy Inquiries

For inquiries, vulnerability disclosures, or privacy audits, contact the project maintainers via [GitHub Discussions](https://github.com/KrocPDF/KrocPDF/discussions) or email `security@krocpdf.app`.
