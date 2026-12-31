# Tech Savvy Biz AI Marketing Toolkit

AI-powered marketing tools designed to help small businesses quickly generate optimized marketing content.

## Live Application
https://tsb-ai-tools.vercel.app

---

## Current Tools

- YouTube SEO Generator
- Blog Post Generator
- Google Business Profile Post Generator
- Social Media Caption Generator
- Local SEO Keyword Generator

---

## Purpose

This toolkit helps small businesses create marketing content faster and improve online visibility using AI.

It is part of the **Tech Savvy Biz Solutions AI ecosystem** designed for:

• Local marketing automation  
• AI visibility optimization  
• Lead generation systems  
• Content creation tools

---

## Technology Stack

Frontend
- HTML
- JavaScript

Backend
- OpenAI API

Hosting
- Vercel

---

## Configuration

Set these as Vercel environment variables. Never put their values in this repository.

| Variable | Required | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | Yes | OpenAI access |
| `GHL_TOOLKIT_WEBHOOK_URL` | Yes, for leads | HighLevel inbound webhook. Without it, content is still created but no lead reaches HighLevel. |
| `TOOLKIT_OPENAI_MODEL` | No | Replaces the default model, `gpt-6-luna`. The model must support reasoning effort `none` and structured outputs. |
| `TOOLKIT_ENABLED` | No | Set to `false` to pause AI generation |

Changes to these settings take effect on the next deployment.

Run the tests (no live calls, no cost): `node --test tests/*.test.mjs`

---

## Repository Structure

/api  
index.html

---

## Future Tools

Planned additions:

- Google Review Response Generator
- Website Headline Generator
- Ad Copy Generator
- Email Campaign Generator
- Local SEO Audit Generator

---

## Monetization

The toolkit includes an upgrade path to:

**HighLevel CRM + Automation Platform**

Affiliate Link  
https://www.gohighlevel.com/?fp_ref=xow29

---

## Created By

Floyd Franks  
Founder — Tech Savvy Biz Solutions

