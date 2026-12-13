import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Adjunta el token JWT automáticamente si existe sesión administrativa
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Si la sesión ya no es válida (usuario desactivado, contraseña cambiada, token
// vencido), se cierra y se vuelve al login con un aviso.
api.interceptors.response.use(
  (res) => res,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || "";
    const hadSession = Boolean(localStorage.getItem("token"));
    if (status === 401 && hadSession && !url.includes("/auth/login") && !url.includes("/auth/password")) {
      ["token", "user", "superadmin_backup_token", "superadmin_backup_user"].forEach((k) => localStorage.removeItem(k));
      if (!window.location.pathname.startsWith("/admin/login")) {
        window.location.assign("/admin/login?sesion=vencida");
      }
    }
    return Promise.reject(error);
  },
);

export default api;
