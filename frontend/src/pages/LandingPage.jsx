import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Store,
  ArrowRight,
  Play,
  CheckCircle2,
  Package,
  CreditCard,
  Truck,
  Percent,
  MessageSquareText,
  Smartphone,
  ShieldCheck,
  Clock,
  Layers,
  AlertTriangle,
  ChevronDown,
  Send,
  ExternalLink,
  Sparkles,
  Tag,
  Printer,
  Menu,
  X,
} from "lucide-react";

const WHATSAPP_NUMBER = "5491176850348";
const WHATSAPP_DISPLAY = "+54 9 11 7685-0348";
const CONTACT_EMAIL = "birchenzmartin@gmail.com";
const INSTAGRAM_HANDLE = "birchenz_martin_";
const COMPANY_URL = "https://mbsoftware.com.ar";

// Opcional: pegá aquí tu URL de YouTube embed (ej: "https://www.youtube.com/embed/TU_ID") o archivo .mp4
const DEMO_VIDEO_URL = "";

const buildWhatsAppLink = (text) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

const PROBLEM_SOLUTIONS = [
  {
    problem: "Sobreventas entre local físico y tienda web",
    detail:
      "Cuando un cliente compra online el último artículo que acabás de vender en el mostrador, se generan reclamos y devoluciones.",
    solution:
      "Control de stock atómico (ACID) con descuento rápido -1/+1 de mostrador sincronizado al instante con la web.",
  },
  {
    problem: "Consultas de WhatsApp sin respuesta fuera de horario",
    detail:
      "Responder precios, talles disponibles y costos de envío manualmente demora la venta y hace que el cliente compre en otro lado.",
    solution:
      "Asistente IA en WhatsApp conectado a tu catálogo que consulta stock real, cotiza envíos por CP y genera el pedido 24/7.",
  },
  {
    problem: "Horas perdidas remarcando precios y armando envíos",
    detail:
      "Actualizar cientos de variantes una por una y calcular envíos o escribir etiquetas a mano frena la operación diaria.",
    solution:
      "Remarcación masiva por porcentaje o monto fijo por categoría, cotización Correo Argentino / Andreani y etiquetas 10x15 cm en 1 clic.",
  },
];

const CORE_MODULES = [
  {
    icon: Package,
    name: "Catálogo, Variantes y Stock Mostrador",
    description:
      "Administrá productos con múltiples atributos (talle, color, peso, presentación), imágenes en la nube y alertas de stock mínimo.",
    benefit:
      "Ajustá inventario de ventas presenciales con botones -1 / +1 y evitá quiebres de stock en el checkout.",
  },
  {
    icon: CreditCard,
    name: "Cobros con Mercado Pago y Transferencia",
    description:
      "Integración nativa con Mercado Pago Checkout Pro con confirmación automática por webhook, más transferencia bancaria con alias/CBU y efectivo.",
    benefit:
      "Acreditación automática de pedidos pagados sin revisar comprobantes uno por uno.",
  },
  {
    icon: Truck,
    name: "Logística Andreani y Correo Argentino",
    description:
      "Cotizador por Código Postal en el carrito, configuración de zonas locales, envío gratis por monto mínimo e impresión de etiquetas.",
    benefit:
      "Despachá más rápido generando el código de seguimiento y la etiqueta térmica 10x15 cm desde cada pedido.",
  },
  {
    icon: Percent,
    name: "Remarcación Masiva y Cupones",
    description:
      "Actualizá precios de todo el catálogo o por categoría aplicando aumentos/descuentos porcentuales o fijos con redondeo inteligente.",
    benefit:
      "Reaccioná ante listas de proveedores en segundos y creá cupones promocionales con vencimiento y límite de uso.",
  },
  {
    icon: MessageSquareText,
    name: "Asistente IA en WhatsApp",
    description:
      "Chatbot conversacional entrenado con tu catálogo y reglas de negocio que atiende consultas, arma carritos y comparte links de pago.",
    benefit:
      "Convertí conversaciones de WhatsApp en pedidos registrados dentro del mismo panel administrativo.",
  },
  {
    icon: Store,
    name: "Portal Público Camaleón Multi-Tenant",
    description:
      "Cada comercio cuenta con su propia tienda online con logotipo, banner, paleta de colores, horarios y enlaces propios.",
    benefit:
      "Tu marca es protagonista frente a tus clientes mientras mantenés toda la gestión centralizada.",
  },
];

const THEME_PRESETS = [
  {
    id: "vinoteca",
    label: "Vinoteca & Delicatessen",
    storeName: "Vinoteca El Roble",
    slug: "/t/vinoteca-el-roble",
    primary: "#7F1D1D",
    accent: "#D97706",
    bg: "#FAF8F5",
    items: [
      {
        name: "Malbec Reserva 750ml",
        variant: "Caja x 6",
        price: "$42.000",
        stock: "14 disp.",
      },
      {
        name: "Blend de Altura",
        variant: "Botella 750ml",
        price: "$9.800",
        stock: "28 disp.",
      },
    ],
  },
  {
    id: "indumentaria",
    label: "Indumentaria & Urbano",
    storeName: "Norte Studio",
    slug: "/t/norte-studio",
    primary: "#0F172A",
    accent: "#10B981",
    bg: "#F8FAFC",
    items: [
      {
        name: "Buzo Oversize Heavy",
        variant: "Talle L · Negro",
        price: "$34.500",
        stock: "6 disp.",
      },
      {
        name: "Cargo Ripstop",
        variant: "Talle 42 · Arena",
        price: "$39.000",
        stock: "9 disp.",
      },
    ],
  },
  {
    id: "dietetica",
    label: "Almacén Natural & Dietética",
    storeName: "Raíz Orgánica",
    slug: "/t/raiz-organica",
    primary: "#14532D",
    accent: "#65A30D",
    bg: "#F7FEE7",
    items: [
      {
        name: "Mix Frutos Secos Premium",
        variant: "Bolsa 1 Kg",
        price: "$12.400",
        stock: "22 disp.",
      },
      {
        name: "Aceite de Oliva Extra Virgen",
        variant: "Bidón 2 Lts",
        price: "$18.900",
        stock: "11 disp.",
      },
    ],
  },
];

const FAQ_ITEMS = [
  {
    q: "¿Cómo funciona el sistema?",
    a: "Cada comercio recibe un entorno independiente con dos piezas conectadas en tiempo real: un Panel de Administración (para cargar productos, ajustar stock, remarcar precios y gestionar pedidos) y un Portal Público personalizable donde tus clientes compran sin necesidad de crear usuario. Opcionalmente se conecta el Chatbot IA a tu línea de WhatsApp.",
  },
  {
    q: "¿Qué necesito para comenzar?",
    a: "Solo los datos básicos de tu comercio (nombre, logotipo, WhatsApp de pedidos, medios de cobro y tu lista inicial de productos). Nosotros dejamos la instancia lista para que empieces a operar.",
  },
  {
    q: "¿Puedo acceder y administrar desde el celular?",
    a: "Sí. Tanto la tienda pública como el panel de administración son 100% responsivos. Podés confirmar pedidos, cambiar estados, pausar productos o ajustar stock desde el celular, tablet o computadora sin instalar aplicaciones pesadas.",
  },
  {
    q: "¿Cómo se implementa y cuánto demora?",
    a: "Al ser una arquitectura SaaS multi-tenant en la nube, el despliegue de una nueva tienda es inmediato. En menos de 24 horas podés tener tu catálogo publicado con tus colores, medios de pago y logística configurados.",
  },
  {
    q: "¿Qué soporte ofrecen?",
    a: "Brindamos acompañamiento directo durante la puesta en marcha, capacitación para el uso del panel administrativo y soporte técnico continuo por WhatsApp y correo electrónico desde MB Software.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "Contamos con modalidades flexibles según el alcance que necesite tu negocio: Tienda Web Pro, Omnicanal con Chatbot IA en WhatsApp, o Portal Público a medida con dominio propio. Solicitá una cotización o demo y te asesoramos según tu volumen operativo.",
  },
  {
    q: "¿Puedo solicitar una demostración antes de contratar?",
    a: "Por supuesto. Coordinamos una demostración guiada en vivo donde te mostramos el panel administrativo, el proceso de compra, las etiquetas de envío y el funcionamiento del asistente IA.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [playingVideo, setPlayingVideo] = useState(false);
  const [activePreset, setActivePreset] = useState(THEME_PRESETS[0]);
  const [openFaq, setOpenFaq] = useState(0);

  const [leadForm, setLeadForm] = useState({
    name: "",
    business: "",
    whatsapp: "",
    interest: "Tienda Web + Bot IA WhatsApp",
    message: "",
  });
  const [formError, setFormError] = useState("");
  const [formSubmitted, setFormSubmitted] = useState(false);

  const handleLeadSubmit = (e) => {
    e.preventDefault();
    setFormError("");

    if (
      !leadForm.name.trim() ||
      !leadForm.business.trim() ||
      !leadForm.whatsapp.trim()
    ) {
      setFormError(
        "Por favor completá tu nombre, comercio y WhatsApp de contacto.",
      );
      return;
    }

    const text = [
      `Hola MB Software, quiero solicitar una demostración.`,
      `• Nombre: ${leadForm.name.trim()}`,
      `• Comercio / Empresa: ${leadForm.business.trim()}`,
      `• WhatsApp: ${leadForm.whatsapp.trim()}`,
      `• Modalidad de interés: ${leadForm.interest}`,
      leadForm.message.trim() ? `• Consulta: ${leadForm.message.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    setFormSubmitted(true);
    window.open(buildWhatsAppLink(text), "_blank", "noopener,noreferrer");
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 font-sans">
      {/* NAVBAR */}
      <header className="sticky top-0 z-40 bg-[#070B14]/85 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <a href="#inicio" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Store className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white block leading-none">
                MB Software
              </span>
              <span className="text-[11px] font-semibold text-emerald-400">
                Camaleón Commerce SaaS
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-slate-300">
            <a href="#solucion" className="hover:text-white transition">
              Soluciones
            </a>
            <a href="#demo" className="hover:text-white transition">
              Demostración
            </a>
            <a href="#funcionalidades" className="hover:text-white transition">
              Funcionalidades
            </a>
            <a href="#personalizacion" className="hover:text-white transition">
              Personalización
            </a>
            <a href="#faq" className="hover:text-white transition">
              Preguntas frecuentes
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <Link
              to="/admin/login"
              className="px-3.5 py-2 rounded-xl border border-white/10 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition"
            >
              Acceso Clientes
            </Link>
            <a
              href="#contacto"
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition shadow-lg shadow-emerald-500/20"
            >
              Solicitar Demo
            </a>
          </div>

          <button
            type="button"
            aria-label="Abrir menú"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-xl bg-white/5 border border-white/10 text-slate-200"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Mobile Nav */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#0B0F19] border-b border-white/10 px-4 py-4 space-y-3 text-sm">
            <a
              href="#solucion"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-1.5 text-slate-300"
            >
              Soluciones
            </a>
            <a
              href="#demo"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-1.5 text-slate-300"
            >
              Demostración
            </a>
            <a
              href="#funcionalidades"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-1.5 text-slate-300"
            >
              Funcionalidades
            </a>
            <a
              href="#personalizacion"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-1.5 text-slate-300"
            >
              Personalización
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-1.5 text-slate-300"
            >
              Preguntas frecuentes
            </a>
            <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
              <Link
                to="/admin/login"
                className="w-full py-2.5 text-center rounded-xl border border-white/15 text-xs font-bold text-white"
              >
                Acceso Clientes
              </Link>
              <a
                href="#contacto"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full py-2.5 text-center rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold"
              >
                Solicitar Demostración
              </a>
            </div>
          </div>
        )}
      </header>

      {/* A. HERO PRINCIPAL */}
      <section
        id="inicio"
        className="relative overflow-hidden pt-14 pb-20 sm:pt-20 sm:pb-28"
      >
        <div className="absolute top-0 left-1/4 w-[520px] h-[520px] rounded-full bg-emerald-500/12 blur-[140px] pointer-events-none" />
        <div className="absolute bottom-0 right-1/4 w-[440px] h-[440px] rounded-full bg-cyan-500/10 blur-[140px] pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-bold text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              Plataforma E-Commerce Multi-Tenant + IA WhatsApp
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-[1.12]">
              Centralizá tus ventas online, tu mostrador y WhatsApp en un solo
              sistema.
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
              Evitá sobreventas, automatizá la atención por WhatsApp con
              Inteligencia Artificial y gestioná stock, cobros con Mercado Pago
              y envíos por Andreani o Correo Argentino desde un panel simple y
              rápido.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5 pt-2">
              <a
                href="#contacto"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm shadow-xl shadow-emerald-500/20 transition"
              >
                <span>Solicitar una demostración</span>
                <ArrowRight className="w-4 h-4" />
              </a>

              <a
                href="#demo"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-white font-bold text-sm transition"
              >
                <Play className="w-4 h-4 text-emerald-400" />
                <span>Ver cómo funciona</span>
              </a>
            </div>

            <div className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Entorno independiente por comercio
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Sin comisiones por venta del software
              </span>
            </div>
          </div>

          {/* Mockup Realista del Sistema */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl bg-[#0B0F19] border border-white/15 p-4 sm:p-5 shadow-2xl space-y-4">
              {/* Barra superior mockup */}
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 text-[11px] font-mono text-slate-400">
                    panel.mbsoftware.com.ar/admin
                  </span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                  Sincronizado en vivo
                </span>
              </div>

              {/* Tarjetas resumen del panel */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                  <span className="text-[10px] uppercase text-slate-400 block">
                    Pedidos Hoy
                  </span>
                  <strong className="text-lg font-extrabold text-white">
                    18
                  </strong>
                  <span className="text-[10px] text-emerald-400 block mt-0.5">
                    Web + WhatsApp IA
                  </span>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                  <span className="text-[10px] uppercase text-slate-400 block">
                    Stock Crítico
                  </span>
                  <strong className="text-lg font-extrabold text-amber-400">
                    2
                  </strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Alertas activas
                  </span>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3">
                  <span className="text-[10px] uppercase text-slate-400 block">
                    Etiquetas
                  </span>
                  <strong className="text-lg font-extrabold text-cyan-400">
                    Listas
                  </strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Andreani / Correo
                  </span>
                </div>
              </div>

              {/* Simulación de Pedido + Chat IA */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-900/90 border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Pedido #ORD-1048
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                      Pagado MP
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Envío Andreani · CP 3100 · Etiqueta generada
                  </p>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[11px]">
                    <span className="text-slate-300 inline-flex items-center gap-1">
                      <Printer className="w-3.5 h-3.5 text-emerald-400" />{" "}
                      Etiqueta 10x15
                    </span>
                    <span className="font-mono text-emerald-400 font-bold">
                      AND849201AR
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/25 p-3.5 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    Asistente WhatsApp IA
                  </span>
                  <p className="text-[11px] text-slate-200 leading-relaxed">
                    “Hay 6 unidades disponibles en talle L. El envío por Correo
                    Argentino a tu CP sale $4.500. ¿Te genero el link de pago?”
                  </p>
                  <span className="text-[10px] text-emerald-300/80 block">
                    ✓ Stock verificado automáticamente
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* B. PROBLEMA Y SOLUCIÓN */}
      <section
        id="solucion"
        className="py-20 bg-[#0B0F19] border-y border-white/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Diagnóstico operativo
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mt-2">
              Resolvemos los cuellos de botella reales del comercio diario.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PROBLEM_SOLUTIONS.map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-white/[0.03] border border-white/10 p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Problema habitual</span>
                  </div>
                  <h3 className="text-lg font-extrabold text-white">
                    {item.problem}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {item.detail}
                  </p>
                </div>

                <div className="pt-4 border-t border-white/10 space-y-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                    Solución MB Software
                  </span>
                  <p className="text-sm text-slate-200 font-medium leading-relaxed">
                    {item.solution}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* C. DEMOSTRACIÓN DEL SISTEMA (Video Integrado) */}
      <section id="demo" className="py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Recorrido en acción
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Conocé cómo opera el sistema de punta a punta
            </h2>
            <p className="text-sm sm:text-base text-slate-400">
              Mirá cómo se administra el catálogo, cómo compra un cliente en
              minutos y cómo se genera la etiqueta de despacho.
            </p>
          </div>

          <div className="rounded-3xl overflow-hidden border border-white/15 bg-[#0B0F19] shadow-2xl">
            <div className="aspect-video relative flex items-center justify-center bg-gradient-to-br from-slate-900 via-[#0B0F19] to-emerald-950/50">
              {playingVideo && DEMO_VIDEO_URL ? (
                DEMO_VIDEO_URL.endsWith(".mp4") ? (
                  <video
                    src={DEMO_VIDEO_URL}
                    controls
                    autoPlay
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <iframe
                    src={DEMO_VIDEO_URL}
                    title="Demostración Camaleón SaaS - MB Software"
                    className="w-full h-full"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                )
              ) : (
                <div className="p-6 sm:p-10 text-center max-w-xl space-y-5">
                  <button
                    type="button"
                    aria-label="Reproducir demostración del sistema"
                    onClick={() => {
                      if (DEMO_VIDEO_URL) {
                        setPlayingVideo(true);
                      } else {
                        document
                          .getElementById("contacto")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }
                    }}
                    className="w-20 h-20 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center mx-auto shadow-2xl shadow-emerald-500/30 transition transform hover:scale-105 cursor-pointer"
                  >
                    <Play className="w-8 h-8 fill-slate-950 ml-1" />
                  </button>

                  <div className="space-y-2">
                    <h3 className="text-xl font-extrabold text-white">
                      {DEMO_VIDEO_URL
                        ? "Reproducir Demostración del Sistema"
                        : "Demostración Guiada en Vivo con tu Rubro"}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {DEMO_VIDEO_URL
                        ? "Hacé clic para ver el recorrido completo del panel administrativo y la tienda pública."
                        : "Agendá una demo personalizada de 15 minutos por videollamada o WhatsApp y probá el panel en tiempo real."}
                    </p>
                  </div>

                  {!DEMO_VIDEO_URL && (
                    <a
                      href={buildWhatsAppLink(
                        "Hola MB Software, me gustaría ver una demostración en vivo del sistema e-commerce y WhatsApp IA.",
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-emerald-300 transition"
                    >
                      <span>Pedir acceso a demo interactiva por WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* D. FUNCIONALIDADES PRINCIPALES */}
      <section
        id="funcionalidades"
        className="py-20 bg-[#0B0F19] border-y border-white/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Módulos integrados
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Todo lo que necesitás para vender y despachar sin fricciones
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {CORE_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <div
                  key={idx}
                  className="rounded-2xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/10 p-6 flex flex-col justify-between gap-5 transition"
                >
                  <div className="space-y-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-extrabold text-white">
                      {mod.name}
                    </h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/10 text-xs font-semibold text-emerald-300">
                    ✓ {mod.benefit}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* E. BENEFICIOS OPERATIVOS */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-gradient-to-br from-emerald-950/40 via-[#0B0F19] to-slate-900 border border-emerald-500/20 p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                Impacto en tu día a día
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Beneficios concretos desde el primer día de uso
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Diseñado para comercios reales que necesitan orden operativo sin
                depender de planillas sueltas ni procesos manuales repetitivos.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  icon: Clock,
                  title: "Ahorro de tiempo operativo",
                  desc: "Remarcación masiva de precios, comandas térmicas y etiquetas listas para imprimir en segundos.",
                },
                {
                  icon: Layers,
                  title: "Mayor organización comercial",
                  desc: "Pedidos web, retiros en local y ventas asistidas por WhatsApp ordenados por estado en un único tablero.",
                },
                {
                  icon: ShieldCheck,
                  title: "Reducción de errores y reclamos",
                  desc: "Validación transaccional de stock antes de confirmar cada compra para impedir ventas sin disponibilidad.",
                },
                {
                  icon: Smartphone,
                  title: "Acceso centralizado multi-dispositivo",
                  desc: "Consultá métricas, stock bajo y pedidos pendientes desde cualquier navegador móvil o de escritorio.",
                },
              ].map((b, i) => {
                const Icon = b.icon;
                return (
                  <div
                    key={i}
                    className="rounded-2xl bg-[#070B14]/80 border border-white/10 p-5 space-y-2"
                  >
                    <Icon className="w-5 h-5 text-emerald-400" />
                    <h3 className="font-bold text-white text-sm">{b.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {b.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* F. EXPERIENCIA VISUAL DEL PRODUCTO (Vista Previa Interactiva Camaleón) */}
      <section
        id="personalizacion"
        className="py-20 bg-[#0B0F19] border-y border-white/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                Arquitectura Camaleón
              </span>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                Una misma tecnología, adaptada a la identidad de cada comercio
              </h2>
              <p className="text-sm text-slate-400">
                Probá cómo cambia la tienda pública según la configuración
                visual de cada rubro:
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setActivePreset(preset)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activePreset.id === preset.id
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Vista previa de Storefront + Móvil */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div
              className="lg:col-span-8 rounded-3xl overflow-hidden border border-white/15 shadow-2xl flex flex-col"
              style={{ backgroundColor: activePreset.bg, color: "#0F172A" }}
            >
              <div
                className="px-6 py-4 text-white flex items-center justify-between"
                style={{ backgroundColor: activePreset.primary }}
              >
                <div className="flex items-center gap-2.5">
                  <Store className="w-5 h-5" />
                  <span className="font-extrabold text-base">
                    {activePreset.storeName}
                  </span>
                </div>
                <span className="text-xs font-mono opacity-85">
                  {activePreset.slug}
                </span>
              </div>

              <div className="p-6 space-y-5 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span
                      className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full text-white"
                      style={{ backgroundColor: activePreset.accent }}
                    >
                      Catálogo Online
                    </span>
                    <h3 className="text-xl font-extrabold mt-2 text-slate-900">
                      Productos destacados
                    </h3>
                  </div>
                  <span className="text-xs font-semibold text-slate-600">
                    Envíos por Andreani / Correo Argentino · Retiro en local
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activePreset.items.map((prod, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>{prod.variant}</span>
                          <span className="font-semibold text-emerald-700">
                            {prod.stock}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 mt-1">
                          {prod.name}
                        </h4>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="font-extrabold text-base text-slate-900">
                          {prod.price}
                        </span>
                        <span
                          className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
                          style={{ backgroundColor: activePreset.primary }}
                        >
                          Agregar
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* G. Modalidades y Multi-Tenant */}
            <div className="lg:col-span-4 rounded-3xl bg-white/[0.04] border border-white/10 p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                  Modalidades de Implementación
                </span>
                <h3 className="text-xl font-extrabold text-white">
                  Arquitectura Multi-Tenant Flexible
                </h3>
                <ul className="space-y-3 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <Tag className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">
                        Tienda Web Autogestionable:
                      </strong>{" "}
                      Tu propio portal público con colores, logo, medios de
                      cobro y logística configurados a medida.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <MessageSquareText className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">
                        Tienda + Chatbot IA WhatsApp:
                      </strong>{" "}
                      Atención automática 24/7 conectada al inventario real de
                      tu negocio.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Layers className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">
                        Desarrollo / Portal a Medida:
                      </strong>{" "}
                      Dominio propio, diseño institucional exclusivo o
                      integraciones específicas para empresas.
                    </span>
                  </li>
                </ul>
              </div>

              <a
                href="#contacto"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs text-center transition"
              >
                Consultar modalidad para mi negocio
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* H. PREGUNTAS FRECUENTES */}
      <section id="faq" className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Despejá tus dudas
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Preguntas frecuentes
            </h2>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="rounded-2xl bg-[#0B0F19] border border-white/10 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <span className="font-bold text-sm sm:text-base text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-emerald-400 shrink-0 transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-300 leading-relaxed border-t border-white/5 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* I. CTA FINAL & FORMULARIO DE CONVERSIÓN */}
      <section
        id="contacto"
        className="py-20 bg-[#0B0F19] border-t border-white/10"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Empezá hoy
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Solicitá una demostración personalizada
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Completá el formulario o escribinos directamente por WhatsApp. Te
              mostramos cómo funciona la plataforma aplicada a tu catálogo y te
              asesoramos en la puesta en marcha.
            </p>

            <div className="space-y-3 pt-2">
              <a
                href={buildWhatsAppLink(
                  "Hola MB Software, quiero coordinar una demostración de la plataforma e-commerce y el chatbot IA.",
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm transition shadow-lg shadow-emerald-500/20"
              >
                <MessageSquareText className="w-4 h-4" />
                <span>Hablar por WhatsApp ({WHATSAPP_DISPLAY})</span>
              </a>

              <p className="text-xs text-slate-400">
                También podés escribirnos a{" "}
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-emerald-400 underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </p>
            </div>
          </div>

          <form
            onSubmit={handleLeadSubmit}
            className="lg:col-span-7 rounded-3xl bg-[#070B14] border border-white/10 p-6 sm:p-8 space-y-4 shadow-2xl"
          >
            <h3 className="font-extrabold text-lg text-white">
              Coordinar demostración o consulta comercial
            </h3>

            {formError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs">
                {formError}
              </div>
            )}

            {formSubmitted && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                ¡Consulta preparada! Se abrió WhatsApp con tus datos para
                coordinar la demostración directamente con MB Software.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Tu Nombre *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Martín Birchenz"
                  value={leadForm.name}
                  onChange={(e) =>
                    setLeadForm({ ...leadForm, name: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Nombre de tu Comercio / Empresa *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Vinoteca del Centro"
                  value={leadForm.business}
                  onChange={(e) =>
                    setLeadForm({ ...leadForm, business: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Tu WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="Ej: +54 9 11 ..."
                  value={leadForm.whatsapp}
                  onChange={(e) =>
                    setLeadForm({ ...leadForm, whatsapp: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Modalidad de Interés
                </label>
                <select
                  value={leadForm.interest}
                  onChange={(e) =>
                    setLeadForm({ ...leadForm, interest: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white outline-none focus:border-emerald-400"
                >
                  <option value="Tienda Web Pro">Tienda Web Pro</option>
                  <option value="Tienda Web + Bot IA WhatsApp">
                    Tienda Web + Bot IA WhatsApp
                  </option>
                  <option value="Portal Web a Medida">
                    Portal Web a Medida
                  </option>
                </select>
              </div>
            </div>

            <div className="text-sm">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Contanos brevemente sobre tu negocio (opcional)
              </label>
              <textarea
                rows={3}
                placeholder="Rubro, cantidad aproximada de productos o consultas sobre envíos y cobros..."
                value={leadForm.message}
                onChange={(e) =>
                  setLeadForm({ ...leadForm, message: e.target.value })
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-400"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
            >
              <Send className="w-4 h-4" />
              <span>Enviar y coordinar demostración</span>
            </button>
          </form>
        </div>
      </section>

      {/* J. FOOTER */}
      <footer className="bg-[#05080F] border-t border-white/10 py-12 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 text-white">
              <div className="w-7 h-7 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center">
                <Store className="w-4 h-4 stroke-[2.5]" />
              </div>
              <span className="font-extrabold text-sm">MB Software</span>
              <span className="text-slate-500">·</span>
              <span className="text-emerald-400 font-semibold">
                Camaleón Commerce SaaS
              </span>
            </div>
            <p className="text-slate-500">
              Desarrollo de software comercial, plataformas multi-tenant y
              automatización con IA.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a
              href={buildWhatsAppLink(
                "Hola MB Software, te consulto desde la web.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-emerald-400 transition"
            >
              WhatsApp: {WHATSAPP_DISPLAY}
            </a>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hover:text-emerald-400 transition"
            >
              {CONTACT_EMAIL}
            </a>
            <a
              href={`https://instagram.com/${INSTAGRAM_HANDLE}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-emerald-400 transition"
            >
              @{INSTAGRAM_HANDLE}
            </a>
            <a
              href={COMPANY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-emerald-400 transition inline-flex items-center gap-1"
            >
              mbsoftware.com.ar <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
