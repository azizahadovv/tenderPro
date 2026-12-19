package uz.nsb.lot.config;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import uz.nsb.lot.domain.AppUser;

public final class CurrentUser {
    private CurrentUser() {}
    public static AppUser get() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a != null && a.getPrincipal() instanceof AppUser u) return u;
        return null;
    }
    public static String name() { AppUser u = get(); return u == null ? "tasdiqlanmadi" : u.getUsername(); }
    public static boolean isAdmin() { AppUser u = get(); return u != null && "ADMIN".equals(u.getRole()); }
    public static boolean isPricer() { AppUser u = get(); return u != null && ("PRICER".equals(u.getRole()) || "AGENT".equals(u.getRole())); }
    public static boolean canEdit() { AppUser u = get(); return u != null && !"VIEWER".equals(u.getRole()); }
}
