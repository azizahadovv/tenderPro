package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.Util;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Lot tavsifi (Hisoblansin N) — Kod.gs az_shop_/az_auction_/az_etender_/az_xt_ */
@Component
@RequiredArgsConstructor
public class DescriptionBuilder {
    private final PlatformFetcher pf;

    /** null = bu platformadan avtomat olinmaydi (cooperation, ebirja) */
    public String build(String link) {
        Matcher m;
        if ((m = Pattern.compile("xarid\\.uzex\\.uz/shop/lot-details/(\\d+)").matcher(link)).find()) return shop(m.group(1));
        if ((m = Pattern.compile("xarid\\.uzex\\.uz/auction/detail/(\\d+)").matcher(link)).find()) return auction(m.group(1));
        if ((m = Pattern.compile("etender\\.uzex\\.uz/lot/(\\d+)").matcher(link)).find()) return etender(m.group(1));
        if ((m = Pattern.compile("xt-xarid\\.uz/procedure/(\\d+)").matcher(link)).find()) return xt(m.group(1));
        return null;
    }

    private static class Lines {
        final List<String> l = new ArrayList<>();
        void push(String s) { l.add(s); }
        void add(String k, Object v) {
            if (v == null) return;
            String s = v.toString().trim();
            if (s.isEmpty() || s.equals("null") || s.equals("undefined")) return;
            l.add(k + ": " + s);
        }
        String out() { String s = String.join("\n", l); return s.length() > 49000 ? s.substring(0, 49000) : s; }
    }
    private static String t(JsonNode n) { return PlatformFetcher.txt(n); }
    private static boolean has(JsonNode o, String k) { return PlatformFetcher.has(o, k); }
    private static String d(String s) { Instant x = Util.parseDate(s); return x == null ? (s == null ? "" : s) : Util.fmtDt(x); }
    private static String n(JsonNode v) {
        if (v == null || v.isNull()) return "";
        BigDecimal b = PlatformFetcher.num(v);
        if (b == null) return v.asText();
        NumberFormat nf = NumberFormat.getInstance(Locale.forLanguageTag("ru-RU"));
        nf.setMaximumFractionDigits(2);
        return nf.format(b);
    }
    private static String ws(String s) { return s == null ? "" : s.replaceAll("\\s+", " ").trim(); }

    public String shop(String id) {
        JsonNode j = pf.rawShop(id);
        Lines L = new Lines();
        L.push("📦 " + t(j.get("product_name")).trim() + (has(j, "lot_display_no") ? "  (Lot № " + t(j.get("lot_display_no")) + ")" : ""));
        L.add("Kategoriya", t(j.get("category_name")));
        L.add("Miqdori", ((has(j, "lot_amount") ? t(j.get("lot_amount")) : t(j.get("amount"))) + " " + t(j.get("unit_name"))).trim());
        if (has(j, "price")) L.add("Boshlang'ich narx (1 dona)", n(j.get("price")) + " so'm");
        L.add("Boshlanish", d(t(j.get("lot_start_date"))));
        L.add("Tugash", d(t(j.get("lot_end_date"))));
        if (has(j, "delivery_term")) L.add("Yetkazish muddati", t(j.get("delivery_term")) + " " + t(j.get("delivery_term_period_name")));
        L.add("Holati", t(j.get("lot_status_name")));
        L.push(""); L.push("🏷 Tovar xususiyatlari:");
        L.add("Marka", t(j.get("mark_name")));
        L.add("Ishlab chiqaruvchi", t(j.get("manufacturer_name")));
        L.add("Ishlab chiqarilgan mamlakat", t(j.get("producer_country_name")));
        L.add("Mahalliy ishlab chiqaruvchi", j.path("is_local_manufacturer").asBoolean(false) ? "Ha" : "Yo'q");
        L.add("Litsenziya kerakmi", j.path("is_license_required").asBoolean(false) ? "Ha" + (has(j, "license_name") ? " — " + t(j.get("license_name")) : "") : "Yo'q");
        if (has(j, "guarantee_period")) L.add("Kafolat muddati", t(j.get("guarantee_period")) + " " + t(j.get("guarantee_period_name")));
        if (has(j, "shelf_life")) L.add("Yaroqlilik muddati", t(j.get("shelf_life")) + " " + t(j.get("shelf_life_name")));
        if (has(j, "condition")) { L.push(""); L.push("⚙️ Texnik parametrlar:"); L.push(ws(t(j.get("condition")))); }
        List<String> props = new ArrayList<>();
        for (JsonNode p : pf.arr(j.get("js_properties"))) {
            if (has(p, "user_value") && !"Единица измерения".equals(t(p.get("property_name"))))
                props.add("• " + t(p.get("property_name")) + ": " + t(p.get("user_value")));
        }
        if (!props.isEmpty()) { L.push(""); L.push("📋 Buyurtmachi talablari:"); props.forEach(L::push); }
        return L.out();
    }

    public String auction(String id) {
        JsonNode j = pf.rawAuction(id);
        Lines L = new Lines();
        L.push("🔨 AUKSION  (Lot № " + (has(j, "display_no") ? t(j.get("display_no")) : id) + ")");
        L.add("Kategoriya", t(j.get("category_name")));
        L.add("Buyurtmachi", t(j.get("customer_name")));
        List<String> addr = new ArrayList<>();
        for (String k : new String[]{"region_name", "district_name", "street"}) if (has(j, k)) addr.add(t(j.get(k)));
        L.add("Manzil", String.join(", ", addr));
        L.add("Telefon", t(j.get("phone")));
        if (has(j, "start_cost")) L.add("Boshlang'ich summa", n(j.get("start_cost")) + " " + (has(j, "currency_name") ? t(j.get("currency_name")) : "so'm"));
        L.add("Zakalat", n(j.get("bid_pledge")));
        L.add("Komissiya", n(j.get("bid_comission")));
        L.add("Boshlanish", d(t(j.get("start_date"))));
        L.add("Tugash", d(t(j.get("end_date"))));
        if (has(j, "delivery_days")) L.add("Yetkazish muddati", t(j.get("delivery_days")) + " kun");
        L.add("Holati", t(j.get("status_name")));
        L.add("Izoh", t(j.get("description")));
        JsonNode det = pf.arr(j.get("js_details"));
        if (det.size() > 0) {
            L.push(""); L.push("📦 Tovarlar:");
            int i = 0;
            for (JsonNode p : det) {
                i++;
                L.push(i + ") " + t(p.get("product_name")) + " — " + t(p.get("quantity")) + " ta × " + n(p.get("price")) + " = " + n(p.get("start_cost")) + (has(p, "product_code") ? "  [" + t(p.get("product_code")) + "]" : ""));
                if (has(p, "description")) L.push("   " + ws(t(p.get("description"))));
            }
        }
        JsonNode cond = pf.arr(j.get("js_conditions"));
        if (cond.size() > 0) { L.push(""); L.push("📋 Shartlar:"); for (JsonNode c : cond) L.push("• " + t(c.get("condition_name"))); }
        JsonNode files = pf.arr(j.get("js_files"));
        if (files.size() > 0) {
            List<String> fs = new ArrayList<>();
            for (JsonNode f : files) fs.add((has(f, "type_name") ? t(f.get("type_name")) + " — " : "") + (has(f, "custom_name") ? t(f.get("custom_name")) : t(f.get("name"))));
            L.push(""); L.push("📎 Fayllar: " + String.join("; ", fs));
        }
        return L.out();
    }

    public String etender(String id) {
        JsonNode j = pf.rawEtender(id);
        Lines L = new Lines();
        L.push("📑 " + (has(j, "type_name") ? t(j.get("type_name")) : "TENDER") + "  (Lot № " + (has(j, "display_no") ? t(j.get("display_no")) : id) + ")");
        L.add("Buyurtmachi", t(j.get("customer_name")) + (has(j, "customer_tin") ? " (STIR " + t(j.get("customer_tin")) + ")" : ""));
        if (has(j, "start_cost")) L.add("Boshlang'ich summa", n(j.get("start_cost")) + " so'm");
        L.add("Baholash usuli", t(j.get("valuation_name")));
        L.add("Boshlanish", d(t(j.get("start_date"))));
        L.add("Tugash", d(t(j.get("end_date"))));
        if (has(j, "pledge_name") || has(j, "pledge_value")) L.add("Zakalat", t(j.get("pledge_name")) + (has(j, "pledge_value") ? " — " + t(j.get("pledge_value")) + "%" : ""));
        if (has(j, "advance_payment_perc")) L.add("Avans", t(j.get("advance_payment_perc")) + "%");
        L.add("To'lov turi", t(j.get("payment_type_name")));
        if (has(j, "term_payment_days")) L.add("To'lov muddati", t(j.get("term_payment_days")) + " kun");
        L.add("Ko'rib chiqish", t(j.get("consider_procedure")));
        L.add("Holati", t(j.get("status_name")));
        L.add("Izoh", t(j.get("description")));
        JsonNode contacts = pf.arr(j.get("contacts"));
        if (contacts.size() > 0) {
            List<String> cs = new ArrayList<>();
            for (JsonNode c : contacts) cs.add(t(c.get("Fullname")) + (has(c, "Job_title") ? " (" + t(c.get("Job_title")) + ")" : ""));
            L.add("Mas'ul shaxs", String.join("; ", cs));
        }
        List<JsonNode> prods = new ArrayList<>();
        pf.arr(j.get("budget_products")).forEach(prods::add);
        pf.arr(j.get("products")).forEach(prods::add);
        if (!prods.isEmpty()) {
            L.push(""); L.push("📦 Tovarlar (" + prods.size() + " ta):");
            int i = 0;
            for (JsonNode p : prods) {
                i++;
                L.push(i + ") " + t(PlatformFetcher.gi(p, "Product_Name", "product_name")) + " — " + t(PlatformFetcher.gi(p, "Quantity", "quantity")) + " × " + n(PlatformFetcher.gi(p, "Price", "price")) + " = " + n(PlatformFetcher.gi(p, "Cost", "cost")) + (has(p, "Product_Code") ? "  [" + t(p.get("Product_Code")) + "]" : ""));
                String dsc = t(PlatformFetcher.gi(p, "Description", "description"));
                if (!dsc.isEmpty()) L.push("   Tavsif: " + ws(dsc));
                if (has(p, "Delivery_Term")) L.push("   Yetkazish: " + t(p.get("Delivery_Term")) + " kun" + (has(p, "Guarantee_Term") ? "; Kafolat: " + t(p.get("Guarantee_Term")) + " " + t(p.get("Term_Period_Name")) : ""));
                List<String> pr = new ArrayList<>();
                for (JsonNode x : pf.arr(PlatformFetcher.gi(p, "Js_Properties", "js_properties")))
                    if (has(x, "User_Value")) pr.add(t(x.get("Property_Name")) + " — " + t(x.get("User_Value")));
                if (!pr.isEmpty()) L.push("   Xususiyatlar: " + String.join("; ", pr));
            }
        }
        JsonNode q = pf.arr(j.get("fields"));
        if (q.size() > 0) { L.push(""); L.push("📋 Talablar / mezonlar:"); for (JsonNode f : q) L.push("• " + ws(t(f.get("Label"))) + (has(f, "Max_Score") ? "  (max " + t(f.get("Max_Score")) + " ball)" : "")); }
        List<String> files = new ArrayList<>();
        if (has(j, "tech_file_name")) files.add("Texnik topshiriq");
        if (has(j, "tech_doc_file_name")) files.add("Texnik hujjat");
        if (has(j, "contract_proform_file_name")) files.add("Shartnoma loyihasi");
        if (has(j, "add_file_name")) files.add("Qo'shimcha fayl");
        if (!files.isEmpty()) { L.push(""); L.push("📎 Fayllar: " + String.join(", ", files) + " — saytdan yuklab oling"); }
        return L.out();
    }

    public String xt(String procId) {
        JsonNode r = pf.rawXt(procId);
        JsonNode f = r.path("fields");
        JsonNode g = r.path("new_pgz_good");
        Lines L = new Lines();
        L.push("🛒 XT-XARID  (Protsedura № " + procId + ")");
        if (has(g, "product_name")) L.add("Tovar", t(g.get("product_name")));
        if (g.isObject()) for (Iterator<String> it = g.fieldNames(); it.hasNext(); ) {
            String k = it.next(); JsonNode v = g.get(k);
            if (k.equals("product_name") || v.isNull() || v.isContainerNode() || v.asText().trim().isEmpty()) continue;
            L.add(k, v.asText());
        }
        if (f.isObject() && f.size() > 0) {
            L.push(""); L.push("📋 Maydonlar:");
            for (Iterator<String> it = f.fieldNames(); it.hasNext(); ) {
                String k = it.next(); JsonNode item = f.get(k);
                if (item == null || item.isNull()) continue;
                JsonNode v = item.isObject() ? item.get("value") : item;
                if (v == null || v.isNull()) continue;
                String txt;
                if (v.isContainerNode()) {
                    if (v.isArray() && v.size() > 0 && v.get(0).has("name")) {
                        List<String> names = new ArrayList<>(); v.forEach(x -> names.add(t(x.get("name")))); txt = String.join(", ", names);
                    } else continue;
                } else if (v.isBoolean()) txt = v.asBoolean() ? "Ha" : "Yo'q";
                else txt = v.asText();
                String label = k;
                if (item.isObject()) for (String lk : new String[]{"label", "title", "name"}) if (has(item, lk)) { label = t(item.get(lk)); break; }
                label = label.replaceFirst("^[-!\\s]+", "");
                txt = ws(txt.replaceAll("<[^>]+>", " "));
                if (txt.isEmpty() || txt.equals("nil") || label.toLowerCase().contains("количество просмотров")) continue;
                L.push("• " + label + ": " + txt);
            }
        }
        return L.out();
    }
}
