import { expect, test } from '@playwright/test';
import { cuentaPendiente, simularServicios } from './simulado';

// RF-02 / RN-03: el administrador aprueba, suspende y reactiva una cuenta verificada; rechazar y suspender piden motivo.
test('el administrador resuelve una cuenta pendiente y la suspende y reactiva con motivo', async ({ page }) => {
  const m = await simularServicios(page, { cuentas: [cuentaPendiente()], roles: ['ADMINISTRADOR'] });
  await page.goto('/cuentas/ingresar');
  await page.getByLabel('Correo institucional').fill('admin@espe.edu.ec');
  await page.getByLabel('Contraseña').fill('Clave2026');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL('/cuentas/administracion');

  // Al recargar la lista aparece otro status («Cargando cuentas…»); el aviso de resultado empieza con «Listo:».
  const aviso = page.getByRole('status').filter({ hasText: /^Listo:/ });
  const pestana = (nombre: string) => page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: nombre });
  await expect(pestana('Por revisar')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Estado: PENDIENTE')).toBeVisible();

  // Rechazar sin motivo no llega a M1: el error se muestra junto al campo.
  await page.getByRole('button', { name: 'Rechazar la cuenta de lperez@espe.edu.ec' }).click();
  const motivo = page.getByLabel('Motivo para rechazar (obligatorio)');
  await expect(motivo).toBeFocused();
  await page.getByRole('button', { name: 'Confirmar: Rechazar' }).click();
  await expect(motivo).toHaveAccessibleDescription('⚠ Escribe el motivo; se enviará a la persona por correo');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  expect(m.escrituras).toHaveLength(1); // solo el inicio de sesión

  await page.getByRole('button', { name: 'Aprobar la cuenta de lperez@espe.edu.ec' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar: Aprobar' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(aviso).toHaveText('Listo: Cuenta de lperez@espe.edu.ec aprobada. Se le avisó por correo.');
  await expect(page.getByText('No hay cuentas en este estado.')).toBeVisible();

  // Las pestañas se usan con teclado y el estado se lee como texto en cada cuenta.
  await pestana('Activas').focus();
  await page.keyboard.press('Enter');
  await expect(pestana('Activas')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Estado: ACTIVA')).toBeVisible();

  await page.getByRole('button', { name: 'Suspender la cuenta de lperez@espe.edu.ec' }).click();
  await page.getByLabel('Motivo para suspender (obligatorio)').fill('Uso indebido de la plataforma');
  await page.getByRole('button', { name: 'Confirmar: Suspender' }).click();
  await expect(aviso).toContainText('suspendida');

  await pestana('Suspendidas').click();
  await page.getByRole('button', { name: 'Reactivar la cuenta de lperez@espe.edu.ec' }).click();
  await page.getByRole('button', { name: 'Confirmar: Reactivar' }).click();
  await expect(aviso).toContainText('reactivada');

  expect(m.cuentas[0].status).toBe('ACTIVA');
  expect(m.escrituras.slice(1).map(e => [e.ruta.split('/').pop(), e.cuerpo, e.csrf])).toEqual([
    ['approve', {}, 'csrf-prueba'],
    ['suspend', { motivo: 'Uso indebido de la plataforma' }, 'csrf-prueba'],
    ['reactivate', {}, 'csrf-prueba'],
  ]);
});

test('sin sesión de administrador el panel ofrece iniciar sesión', async ({ page }) => {
  await page.route('**/api/v1/accounts?*', route =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ message: 'Inicia sesión para continuar' }) }));
  await page.goto('/cuentas/administracion');
  await expect(page.getByRole('alert')).toHaveText('Error: Inicia sesión para continuar');
  await expect(page.getByRole('link', { name: 'Iniciar sesión como administrador' })).toHaveAttribute('href', '/cuentas/ingresar');
});
