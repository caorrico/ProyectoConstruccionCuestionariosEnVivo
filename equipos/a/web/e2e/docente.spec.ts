import { expect, test } from '@playwright/test';
import { ID_CUESTIONARIO, simularServicios } from './simulado';

// RF-03, RF-04, RF-06 y contrato v1 (catálogo): el docente ingresa, arma un borrador, lo corrige y lo publica.
test('el docente crea, corrige y publica un cuestionario y lo ve listo para una partida', async ({ page }) => {
  const m = await simularServicios(page);
  await page.goto('/cuentas/ingresar');
  await page.getByLabel('Correo institucional').fill('docente@espe.edu.ec');
  await page.getByLabel('Contraseña').fill('equivocada');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Error: Correo o contraseña incorrectos');

  await page.getByLabel('Contraseña').fill('Clave2026');
  await page.getByLabel('Contraseña').press('Enter');
  await expect(page).toHaveURL('/cuestionarios');

  await page.getByLabel('Título del nuevo cuestionario').fill('Fracciones');
  await page.getByRole('button', { name: 'Crear borrador' }).click();
  await expect(page).toHaveURL(`/cuestionarios/${ID_CUESTIONARIO}`);
  const publicar = page.getByRole('button', { name: 'Publicar' });
  await expect(publicar).toBeDisabled();
  await expect(publicar).toHaveAccessibleDescription(/Corrige los errores/);

  // RF-06: una pregunta incompleta se guarda, pero queda marcada «con errores» y Publicar sigue deshabilitado.
  await page.getByRole('button', { name: /Agregar pregunta/ }).click();
  await expect(publicar).toHaveAccessibleDescription(/Guarda los cambios/);
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByRole('status')).toContainText('revisa las preguntas marcadas');
  await expect(page.getByRole('group', { name: /Pregunta 1: .* — con errores/ })).toBeVisible();
  await expect(page.getByText('Marca la opción correcta')).toBeVisible();
  await expect(publicar).toBeDisabled();

  await page.getByLabel('Enunciado').fill('¿Cuánto es 1/2 + 1/4?');
  for (const [i, texto] of ['2/6', '3/4', '1/8', '2/4'].entries()) await page.getByLabel(`Texto de la opción ${i + 1}`).fill(texto);
  // La correcta se marca con teclado: Mayús+Tab desde el texto llega al radio y las flechas recorren el grupo.
  await page.getByLabel('Texto de la opción 1').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('radio', { name: 'Opción 1 es la correcta' })).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Opción 2 es la correcta' })).toBeChecked();
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByRole('status')).toHaveText('Listo: Borrador guardado; no tiene errores.');

  const guardada = m.cuestionarios[0].questions[0];
  expect(guardada.data.options.map((o: { text: string }) => o.text)).toEqual(['2/6', '3/4', '1/8', '2/4']);
  expect(guardada.correct_answer).toEqual({ option_id: guardada.data.options[1].id });

  await publicar.click();
  await expect(page.getByRole('status')).toContainText('Cuestionario publicado');
  await expect(page.getByText('Estado: Publicado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Archivar' })).toBeVisible();
  await expect(page.getByLabel('Enunciado')).toBeDisabled();

  await page.getByRole('link', { name: 'Mis cuestionarios' }).click();
  const partida = page.getByRole('link', { name: 'Crear partida con «Fracciones»' });
  await expect(partida).toHaveAttribute('href', `/partidas/nueva?quiz_id=${ID_CUESTIONARIO}`);

  // Todas las escrituras con cookie llevan el doble envío CSRF.
  expect(m.escrituras.filter(e => !e.ruta.endsWith('/auth/login')).every(e => e.csrf === 'csrf-prueba')).toBe(true);
});

test('la pantalla de ingreso cabe en 360 px y muestra el foco del teclado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/cuentas/ingresar');
  const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(desborde).toBe(0);

  await page.keyboard.press('Tab');
  const saltar = page.getByRole('link', { name: 'Saltar al contenido' });
  await expect(saltar).toBeFocused();
  await expect(saltar).toBeInViewport();
  const contorno = await saltar.evaluate(el => getComputedStyle(el).outlineStyle);
  expect(contorno).not.toBe('none');
});
