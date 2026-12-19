package uz.nsb.lot.fetch;

import java.util.List;

/** Platformaning "yangi faol lotlar" ro'yxatini beruvchi manba (avtomatik tortish uchun) */
public interface PullSource {
    /** Util.platform() kodi: shop | auc | et | xt | coop */
    String code();
    /** Lot tushadigan ro'yxat: Elektron Do'kon | Auksion | Tender */
    String list();
    /** Faol lotlar. pages — har so'rov uchun eng ko'pi nechta sahifa; keywords/categories — Sozlamalardagi ro'yxatlar
     *  (manba serverda filtrlay olsa ishlatadi, bo'lmasa hammasini qaytaradi — yakuniy saralashni xizmat qiladi) */
    List<Item> newest(int pages, List<String> keywords, List<String> categories);

    /** Kategoriya nomi → ENKT/OKPD kodi boshi (ba'zi platformalar lotda faqat kod beradi) */
    java.util.Map<String, String> ENKT = java.util.Map.of(
            "оборудование компьютерное, электронное и оптическое", "26.",
            "оборудование электрическое", "27.",
            "машины и оборудование, не включенные в другие группировки", "28.");

    /** Sozlamalardagi kategoriyalardan: kod boshi → kategoriya nomi */
    static java.util.Map<String, String> codes(List<String> categories) {
        java.util.Map<String, String> m = new java.util.LinkedHashMap<>();
        for (String c : categories) { String code = ENKT.get(uz.nsb.lot.service.AutoPullService.clean(c)); if (code != null) m.put(code, c); }
        return m;
    }

    /** Yozuvli yurish tugagach chaqiriladi (manba o'z holatini saqlaydi); sinov yurishida chaqirilmaydi */
    default void commit() {}
    /** false: mos kelmagan lotlar «ko'rilgan» jadvaliga yozilmaydi (manba ularni baribir qayta ko'rmaydi) */
    default boolean rememberMisses() { return true; }

    class Item {
        /** Bo'sh bo'lmasa manbaning list() o'rniga shu ro'yxatga tushadi */
        public String list;
        public String link = "";
        /** Takror kaliti; bo'sh bo'lsa linkdan olinadi (bitta sahifaga bir necha lot to'g'ri kelsa kerak) */
        public String key;
        public String name = "";
        public String category = "";
        /** Ro'yxatning o'zida to'liq ma'lumot bo'lsa (alohida tortish shart emas) */
        public LotData data;
    }
}
