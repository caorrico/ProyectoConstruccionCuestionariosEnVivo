import React from 'react';
import { createRoot } from 'react-dom/client';
import './ui.css';
import './juego.css';
import { Estudiante } from './student';
import { Docente } from './teacher';
import { Administracion } from './admin';

// Rutas servidas por el gateway: /jugar (estudiante), /partidas/* (docente) y /admin/partidas (administrador).
const ruta = location.pathname;
const titulo = ruta.startsWith('/admin') ? 'Monitoreo de partidas' : ruta.startsWith('/partidas') ? 'Partidas' : 'Jugar';
document.title = `${titulo} · Cuestionarios en Vivo`;
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{ruta.startsWith('/admin') ? <Administracion /> : ruta.startsWith('/partidas') ? <Docente /> : <Estudiante />}</React.StrictMode>,
);
