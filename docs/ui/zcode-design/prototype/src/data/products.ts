import type { Category, Product } from "../lib/model";

/* Fictional inventory aligned with the real schema examples:
   Estado: "Preparar" | "Publicado" (fixture values), Categoria select, Qtd Stock number,
   Preço Listado number, Produto title. Page IDs are fictional UUID-shaped values. */

export const CATEGORIES: Category[] = [
  { id: "roupa", name: "Roupa" },
  { id: "calcado", name: "Calçado" },
  { id: "acessorios", name: "Acessórios" },
  { id: "livros", name: "Livros" },
  { id: "electronica", name: "Eletrónica" },
];

export const STATES = ["Preparar", "Publicado"];

const p = (product: Omit<Product, "id">): Product => ({ ...product, id: product.pageId! });

export const PRODUCTS: Product[] = [
  p({
    pageId: "9f1c2a4e-0001-4a2b-8c3d-101112131415",
    name: "Vestido midi floral",
    state: "Preparar",
    categoryId: "roupa",
    quantity: 1,
    price: 18,
    notes: "Sem defeitos. Medidas no anúncio.",
    photos: [
      { id: "vestido-frente", name: "vestido-frente.jpg" },
      { id: "vestido-costas", name: "vestido-costas.jpg" },
      { id: "vestido-detalhe", name: "vestido-detalhe.jpg" },
    ],
    listing: {
      title: "Vestido midi floral Terracota · M",
      description:
        "Vestido midi com padrão floral em tons de terracota. Fechos na frente, manga curta. Medidas: 92 cm de comprimento, 46 cm de peito. Sem defeitos.",
    },
    revision: 3,
    saved: {
      revision: 3,
      listing: {
        title: "Vestido midi floral Terracota · M",
        description:
          "Vestido midi com padrão floral em tons de terracota. Fecho na frente, manga curta. Medidas: 92 cm de comprimento, 46 cm de peito. Sem defeitos.",
      },
      photos: [
        { id: "vestido-frente", name: "vestido-frente.jpg" },
        { id: "vestido-costas", name: "vestido-costas.jpg" },
        { id: "vestido-detalhe", name: "vestido-detalhe.jpg" },
      ],
      fields: { name: "Vestido midi floral", categoryId: "roupa", quantity: 1, price: 18, notes: "Sem defeitos. Medidas no anúncio." },
    },
    pending: null,
  }),
  p({
    pageId: "9f1c2a4e-0002-4a2b-8c3d-101112131415",
    name: "Sapatilhas brancas 39",
    state: "Publicado",
    categoryId: "calcado",
    quantity: 1,
    price: 12,
    notes: "",
    photos: [
      { id: "sapatilha-lado", name: "sapatilha-lado.jpg" },
      { id: "sapatilha-topo", name: "sapatilha-topo.jpg" },
      { id: "sapatilha-par", name: "sapatilha-par.jpg" },
      { id: "sapatilha-caixa", name: "sapatilha-caixa.jpg" },
    ],
    listing: {
      title: "Sapatilhas brancas nº 39",
      description: "Sapatilhas brancas em lona, número 39. Usadas duas vezes, muito bom estado.",
    },
    revision: 2,
    saved: {
      revision: 2,
      listing: { title: "Sapatilhas brancas nº 39", description: "Sapatilhas brancas em lona, número 39. Usadas duas vezes, muito bom estado." },
      photos: [
        { id: "sapatilha-lado", name: "sapatilha-lado.jpg" },
        { id: "sapatilha-topo", name: "sapatilha-topo.jpg" },
        { id: "sapatilha-par", name: "sapatilha-par.jpg" },
        { id: "sapatilha-caixa", name: "sapatilha-caixa.jpg" },
      ],
      fields: { name: "Sapatilhas brancas 39", categoryId: "calcado", quantity: 1, price: 12, notes: "" },
    },
    pending: null,
  }),
  /* No local photo association — exercises the missing-photo state and the
     metadata-only edit path (integration gap described in DESIGN.md). */
  p({
    pageId: "9f1c2a4e-0003-4a2b-8c3d-101112131415",
    name: "Mochila escolar cinzenta",
    state: "Preparar",
    categoryId: "acessorios",
    quantity: 1,
    price: 15,
    notes: "Fotos ainda por preparar.",
    photos: [],
    listing: { title: "", description: "" },
    revision: 1,
    saved: null,
    pending: null,
  }),
  /* Price intentionally unset (optional value missing) and locally edited. */
  p({
    pageId: "9f1c2a4e-0004-4a2b-8c3d-101112131415",
    name: "Camisola cinzenta M",
    state: "Preparar",
    categoryId: "roupa",
    quantity: 2,
    price: null,
    notes: "",
    photos: [
      { id: "camisola-frente", name: "camisola-frente.jpg" },
      { id: "camisola-gola", name: "camisola-gola.jpg" },
    ],
    listing: {
      title: "Camisola cinzenta tamanho M",
      description: "Camisola quente em tons de cinza, tamanho M. Como nova.",
    },
    revision: 4,
    saved: {
      revision: 3,
      listing: { title: "Camisola cinzenta tamanho M", description: "Camisola quente em tons de cinza, tamanho M. Como nova." },
      photos: [
        { id: "camisola-frente", name: "camisola-frente.jpg" },
        { id: "camisola-gola", name: "camisola-gola.jpg" },
      ],
      fields: { name: "Camisola cinzenta M", categoryId: "roupa", quantity: 2, price: null, notes: "" },
    },
    pending: null,
  }),
  p({
    pageId: "9f1c2a4e-0005-4a2b-8c3d-101112131415",
    name: "Livro «Guia prático de costura»",
    state: "Publicado",
    categoryId: "livros",
    quantity: 1,
    price: 4,
    notes: "",
    photos: [{ id: "livro-capa", name: "livro-capa.jpg" }],
    listing: { title: "Livro Guia prático de costura", description: "Livro capa mole em bom estado, 180 páginas." },
    revision: 2,
    saved: {
      revision: 2,
      listing: { title: "Livro Guia prático de costura", description: "Livro capa mole em bom estado, 180 páginas." },
      photos: [{ id: "livro-capa", name: "livro-capa.jpg" }],
      fields: { name: "Livro «Guia prático de costura»", categoryId: "livros", quantity: 1, price: 4, notes: "" },
    },
    pending: null,
  }),
  /* Quantity intentionally unset (optional value missing). */
  p({
    pageId: "9f1c2a4e-0006-4a2b-8c3d-101112131415",
    name: "Fone Bluetooth preto",
    state: "Preparar",
    categoryId: "electronica",
    quantity: null,
    price: 22,
    notes: "Testado antes de envio.",
    photos: [
      { id: "fone-lado", name: "fone-lado.jpg" },
      { id: "fone-ouvido", name: "fone-ouvido.jpg" },
    ],
    listing: {
      title: "Fone Bluetooth preto",
      description: "Auscultadores sem fios preto, bateria de 20 horas, com estojo. Testados.",
    },
    revision: 3,
    saved: {
      revision: 3,
      listing: { title: "Fone Bluetooth preto", description: "Auscultadores sem fios preto, bateria de 20 horas, com estojo. Testados." },
      photos: [
        { id: "fone-lado", name: "fone-lado.jpg" },
        { id: "fone-ouvido", name: "fone-ouvido.jpg" },
      ],
      fields: { name: "Fone Bluetooth preto", categoryId: "electronica", quantity: null, price: 22, notes: "Testado antes de envio." },
    },
    pending: null,
  }),
  p({
    pageId: "9f1c2a4e-0007-4a2b-8c3d-101112131415",
    name: "Camisa azul homem M",
    state: "Preparar",
    categoryId: "roupa",
    quantity: 1,
    price: 8,
    notes: "",
    photos: [
      { id: "camisa-frente", name: "camisa-frente.jpg" },
      { id: "camisa-costas", name: "camisa-costas.jpg" },
      { id: "camisa-dobrada", name: "camisa-dobrada.jpg" },
    ],
    listing: { title: "Camisa azul tamanho M", description: "Camisa clássica azul, algodão, tamanho M. Passada e pronta a usar." },
    revision: 2,
    saved: {
      revision: 2,
      listing: { title: "Camisa azul tamanho M", description: "Camisa clássica azul, algodão, tamanho M. Passada e pronta a usar." },
      photos: [
        { id: "camisa-frente", name: "camisa-frente.jpg" },
        { id: "camisa-costas", name: "camisa-costas.jpg" },
        { id: "camisa-dobrada", name: "camisa-dobrada.jpg" },
      ],
      fields: { name: "Camisa azul homem M", categoryId: "roupa", quantity: 1, price: 8, notes: "" },
    },
    pending: null,
  }),
  p({
    pageId: "9f1c2a4e-0008-4a2b-8c3d-101112131415",
    name: "Calças jeans vintage 32",
    state: "Publicado",
    categoryId: "roupa",
    quantity: 1,
    price: 14,
    notes: "",
    photos: [
      { id: "jeans-frente", name: "jeans-frente.jpg" },
      { id: "jeans-costas", name: "jeans-costas.jpg" },
    ],
    listing: { title: "Calças jeans vintage tamanho 32", description: "Jeans corte reto, tamanho 32, desgaste natural." },
    revision: 2,
    saved: {
      revision: 2,
      listing: { title: "Calças jeans vintage tamanho 32", description: "Jeans corte reto, tamanho 32, desgaste natural." },
      photos: [
        { id: "jeans-frente", name: "jeans-frente.jpg" },
        { id: "jeans-costas", name: "jeans-costas.jpg" },
      ],
      fields: { name: "Calças jeans vintage 32", categoryId: "roupa", quantity: 1, price: 14, notes: "" },
    },
    pending: null,
  }),
  p({
    pageId: "9f1c2a4e-0009-4a2b-8c3d-101112131415",
    name: "Lenço de seda estampado",
    state: "Preparar",
    categoryId: "acessorios",
    quantity: 3,
    price: 7,
    notes: "Três unidades iguais.",
    photos: [
      { id: "lenco-dobrado", name: "lenco-dobrado.jpg" },
      { id: "lenco-padrao", name: "lenco-padrao.jpg" },
    ],
    listing: { title: "Lenço de seda estampado", description: "Lenço de seda com padrão dourado, 70 × 70 cm." },
    revision: 2,
    saved: {
      revision: 2,
      listing: { title: "Lenço de seda estampado", description: "Lenço de seda com padrão dourado, 70 × 70 cm." },
      photos: [
        { id: "lenco-dobrado", name: "lenco-dobrado.jpg" },
        { id: "lenco-padrao", name: "lenco-padrao.jpg" },
      ],
      fields: { name: "Lenço de seda estampado", categoryId: "acessorios", quantity: 3, price: 7, notes: "Três unidades iguais." },
    },
    pending: null,
  }),
  /* Category intentionally unset (optional value missing). */
  p({
    pageId: "9f1c2a4e-0010-4a2b-8c3d-101112131415",
    name: "T-shirt preta L",
    state: "Preparar",
    categoryId: null,
    quantity: 4,
    price: 6,
    notes: "",
    photos: [
      { id: "tshirt-frente", name: "tshirt-frente.jpg" },
      { id: "tshirt-costas", name: "tshirt-costas.jpg" },
    ],
    listing: { title: "T-shirt preta tamanho L", description: "T-shirt básica preta, tamanho L, algodão pesado." },
    revision: 1,
    saved: null,
    pending: null,
  }),
];

/* Source-browser fixtures for the Photos view (fictional Vendas_Online tree). */
export type SourceFile = { id: string; name: string; supported: boolean; photoId?: string; usedBy?: string };
export type SourceFolder = { id: string; path: string; archived: boolean; mixed: boolean; files: SourceFile[] };

export const SOURCE_TREE: SourceFolder[] = [
  {
    id: "inbox-root", path: "", archived: false, mixed: false,
    files: [
      { id: "loose-1", name: "foto-solta-1.png", supported: true },
      { id: "loose-2", name: "foto-solta-2.png", supported: true },
    ],
  },
  {
    id: "inbox-cacheador", path: "01_Inbox/cacheador", archived: false, mixed: false,
    files: [
      { id: "cache-1", name: "01-frente.png", supported: true, photoId: "cacheador-frente" },
      { id: "cache-2", name: "02-detalhe.png", supported: true, photoId: "cacheador-detalhe" },
      { id: "cache-heic", name: "03-extra.HEIC", supported: false },
    ],
  },
  {
    id: "inbox-echarpe", path: "01_Inbox/echarpe", archived: false, mixed: false,
    files: [
      { id: "ech-1", name: "01-dobrado.png", supported: true, photoId: "lenco-dobrado" },
      { id: "ech-2", name: "02-padrao.png", supported: true, photoId: "lenco-padrao" },
    ],
  },
  {
    id: "inbox-misto", path: "01_Inbox/caixa-aleatoria", archived: false, mixed: true,
    files: [{ id: "mix-1", name: "nota.txt", supported: false }],
  },
  {
    id: "arquivo-2024", path: "99_Arquivo/2024/skylanders", archived: true, mixed: false,
    files: [
      { id: "arq-1", name: "parte-1.png", supported: true },
      { id: "arq-2", name: "parte-2.png", supported: true },
    ],
  },
];

/* Cached working drafts shown in Photos (local work, incl. one pending save). */
export const CACHED_DRAFTS = [
  { id: "draft-cacheador", label: "01_Inbox / cacheador · 2 photos", pageId: null as string | null, pending: false, note: "Working copy — not saved to Stock" },
  { id: "draft-cacheador-pendente", label: "01_Inbox / cacheador · 2 photos", pageId: "9f1c2a4e-0011-4a2b-8c3d-101112131415", pending: true, note: "Save pending confirmation in Notion" },
];

