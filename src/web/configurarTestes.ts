import { TextEncoder, TextDecoder } from "node:util";

// React Router requer essas APIs também no ambiente JSDOM dos testes.
Object.assign(globalThis, { TextEncoder, TextDecoder });

// Matchers extras para testes de tela, como toBeInTheDocument().
import "@testing-library/jest-dom/jest-globals";
