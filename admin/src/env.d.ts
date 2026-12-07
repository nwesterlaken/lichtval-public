/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    session?: import('./lib/auth.ts').Session;
    site: import('./lib/site.ts').SiteInfo;
  }
}
