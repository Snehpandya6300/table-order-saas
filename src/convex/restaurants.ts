import { query, mutation, action } from "./_generated/server";
import { v } from "convex/values";

export const getByOwner = query({
  args: { ownerId: v.id("users") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("restaurants")
      .withIndex("by_owner", (q) => q.eq("ownerId", args.ownerId))
      .collect();
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .first();
  },
});

export const getById = query({
  args: { id: v.id("restaurants") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("restaurants").collect();
  },
});

// Get restaurants where the user is a staff member (not owner)
export const getByStaffEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    // Find staff records matching this email
    const staffRecords = await ctx.db
      .query("staff")
      .collect();
    const matchingStaff = staffRecords.filter(
      (s) => s.email.toLowerCase() === args.email.toLowerCase() && s.isActive,
    );
    if (matchingStaff.length === 0) return [];

    // Get the restaurants for these staff records
    const restaurants = [];
    for (const staff of matchingStaff) {
      const restaurant = await ctx.db.get(staff.restaurantId);
      if (restaurant) {
        restaurants.push({
          ...restaurant,
          staffRole: staff.role,
          staffName: staff.name,
        });
      }
    }
    return restaurants;
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    ownerId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await ctx.db.insert("restaurants", {
      ...args,      isOpen: true,
      subscriptionStatus: "trial",
      createdAt: Date.now(),
    });
    return restaurantId;
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const update = mutation({
  args: {
    id: v.id("restaurants"),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    description: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    logoUrl: v.optional(v.string()),
    coverUrl: v.optional(v.string()),
    isOpen: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { id, ...updates } = args;
    await ctx.db.patch(id, updates);
  },
});

/** Send a "new signup" email to the super-admin address whenever a new
 *  restaurant owner finishes signup. Non-blocking: if Resend is not configured
 *  or the user has no email, the signup still succeeds.
 *
 *  Admin destination is hardcoded to snehbeta@gmail.com (the reseller admin).
 */
export const notifyAdminNewUser = action({
  args: {
    restaurantName: v.string(),
    ownerName: v.optional(v.string()),
    ownerEmail: v.optional(v.string()),
    ownerId: v.id("users"),
  },
  handler: async (_ctx, args) => {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.warn("RESEND_API_KEY not configured — skipping new-user email to snehbeta@gmail.com");
      return { sent: false, reason: "no_api_key" };
    }

    const email = args.ownerEmail?.trim();
    if (!email) {
      console.warn("notifyAdminNewUser: owner has no email — skipping");
      return { sent: false, reason: "no_owner_email" };
    }

    const displayName = args.ownerName?.trim() || "a new restaurant owner";

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px;">
        <div style="background: linear-gradient(135deg, #4A8C6F, #6DAA8D); padding: 20px 24px; border-radius: 10px 10px 0 0; margin: -24px -24px 24px -24px;">
          <h1 style="color: #fff; margin: 0; font-size: 22px; font-weight: 700;">🍽️ New Restaurant Signup</h1>
          <p style="color: rgba(255,255,255,0.9); margin: 6px 0 0; font-size: 14px;">QR Table Order — Reseller Admin Alert</p>
        </div>

        <div style="margin-bottom: 20px;">
          <h2 style="font-size: 16px; color: #374151; margin: 0 0 12px; border-bottom: 2px solid #4A8C6F; padding-bottom: 6px;">New Restaurant</h2>
          <table style="width: 100%; font-size: 14px; color: #4b5563;">
            <tr><td style="padding: 6px 0; font-weight: 600; width: 140px;">Restaurant:</td><td style="font-weight: 600; color: #4A8C6F;">${args.restaurantName}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: 600;">Owner:</td><td>${displayName}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: 600;">Owner email:</td><td><a href="mailto:${email}" style="color: #4A8C6F;">${email}</a></td></tr>
            <tr><td style="padding: 6px 0; font-weight: 600;">Signup time:</td><td>${new Date().toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</td></tr>
          </table>
        </div>

        <div style="background: #f9fafb; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
          <p style="margin: 0; font-size: 13px; color: #6b7280;">
            A new restaurant has signed up for QR Table Order. You can set up their menu, tables, and plan from the admin panel.
          </p>
        </div>

        <div style="text-align: center; padding-top: 16px; border-top: 1px solid #e5e7eb;">
          <p style="margin: 0; font-size: 12px; color: #9ca3af;">This email was sent automatically by QR Table Order to the reseller admin (snehbeta@gmail.com).</p>
        </div>
      </div>
    `;

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "QR Table Order <onboarding@resend.dev>",
          to: ["snehbeta@gmail.com"],
          subject: `🆕 New signup — ${args.restaurantName}`,
          html,
          reply_to: email,
        }),
      });

      if (!res.ok) {
        const err = await res.text();
        console.error("Resend API error on new-user email:", err);
        return { sent: false, reason: "api_error", detail: err };
      }

      return { sent: true };
    } catch (err) {
      console.error("New-user email send failed:", err);
      return { sent: false, reason: "network_error" };
    }
  },
});
