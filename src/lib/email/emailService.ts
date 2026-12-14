import * as nodemailer from 'nodemailer';

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface EmailOptions {
  to: string | string[];
  cc?: string | string[];
  replyTo?: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

// Texto libre escrito por usuarios: no debe interpretarse como HTML dentro del correo.
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export class EmailService {
  private transporter;
  private fromEmail: string;
  private fromName: string;

  constructor() {
    const missing: string[] = [];
    if (!process.env.SMTP_HOST) missing.push('SMTP_HOST');
    if (!process.env.SMTP_USER) missing.push('SMTP_USER');
    if (!process.env.SMTP_PASSWORD) missing.push('SMTP_PASSWORD');
    if (missing.length > 0) {
      throw new Error(
        `SMTP configuration missing required environment variables: ${missing.join(', ')}`
      );
    }

    const port = parseInt(process.env.SMTP_PORT || '587');
    // secure=true para puerto 465 (SSL), false para 587 (STARTTLS)
    const secure = port === 465;

    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      },
      tls: {
        // No fallar en certificados inválidos
        rejectUnauthorized: false,
      },
      // Timeouts explícitos para evitar bloqueos en Lambda
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });

    this.fromEmail = process.env.NOTIFICATION_FROM_EMAIL || process.env.SMTP_USER!;
    this.fromName = process.env.NOTIFICATION_FROM_NAME || 'Fonneta Comunicaciones';
  }

  /**
   * Verifica que la conexión SMTP funcione. Útil para health checks.
   */
  async verify(): Promise<boolean> {
    return await this.transporter.verify();
  }

  /**
   * Enviar email genérico
   */
  async sendEmail(options: EmailOptions): Promise<{ messageId: string }> {
    const start = Date.now();
    try {
      // Formatear remitente según RFC 5322: "Nombre Remitente" <correo@ejemplo.com>
      const formattedFrom = `"${this.fromName.replace(/"/g, '')}" <${this.fromEmail}>`;
      const replyToAddress = options.replyTo || this.fromEmail;
      // Dirección para gestionar bajas / contacto (mejora la reputación con Gmail/Yahoo).
      const unsubscribeAddress = process.env.NOTIFICATION_SUPPORT_EMAIL || replyToAddress;

      const info = await this.transporter.sendMail({
        from: formattedFrom,
        replyTo: replyToAddress,
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        ...(options.cc ? { cc: Array.isArray(options.cc) ? options.cc.join(', ') : options.cc } : {}),
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
        })),
        headers: {
          'X-Priority': '3 (Normal)',
          // Señales de correo legítimo/automatizado que reducen la clasificación como spam.
          'List-Unsubscribe': `<mailto:${unsubscribeAddress}?subject=Baja>`,
          'Auto-Submitted': 'auto-generated',
        },
      });
      console.log('[emailService] sendMail OK', {
        messageId: info.messageId,
        accepted: info.accepted?.length,
        rejected: info.rejected?.length,
        ms: Date.now() - start,
      });
      return { messageId: info.messageId };
    } catch (error: any) {
      // Preserva el error original (code, response, command de nodemailer/SMTP)
      console.error('[emailService] sendMail FAILED', {
        ms: Date.now() - start,
        code: error?.code,
        command: error?.command,
        response: error?.response,
        responseCode: error?.responseCode,
        message: error?.message,
      });
      const err = new Error(
        `Email send failed: ${error?.code || ''} ${error?.message || 'unknown'} ${error?.response || ''}`.trim()
      );
      // Preserva el error original como cause para debug
      (err as any).cause = error;
      throw err;
    }
  }

  /**
   * Notificar al proveedor que su documento fue cargado exitosamente
   */
  async sendProviderDocumentUploaded(
    providerEmail: string,
    providerName: string,
    documentType: string
  ): Promise<void> {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Documento Cargado Exitosamente</h2>
        <p>Hola <strong>${providerName}</strong>,</p>
        <p>Tu documento <strong>${documentType}</strong> ha sido cargado exitosamente y está en revisión.</p>
        <p>Te notificaremos cuando haya sido validado por nuestro equipo.</p>
        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 14px;">
          Este es un mensaje automático de Fonneta. Por favor no respondas a este correo.
        </p>
      </div>
    `;

    await this.sendEmail({
      to: providerEmail,
      replyTo: 'administrativo@fonneta.com',
      subject: `Documento ${documentType} cargado exitosamente`,
      html,
      text: `Hola ${providerName}, tu documento ${documentType} ha sido cargado exitosamente y está en revisión.`,
    });
  }

  /**
   * Notificar al admin que hay un nuevo documento para revisar
   */
  async sendAdminDocumentReview(
    documentUrl: string,
    providerName: string,
    documentType: string
  ): Promise<void> {
    const adminEmail = process.env.ADMIN_EMAIL || this.fromEmail;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Nuevo Documento para Revisar</h2>
        <p>El proveedor <strong>${providerName}</strong> ha cargado un nuevo documento:</p>
        <ul>
          <li><strong>Tipo:</strong> ${documentType}</li>
          <li><strong>Proveedor:</strong> ${providerName}</li>
        </ul>
        <p>
          <a href="${documentUrl}" 
             style="display: inline-block; background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin-top: 10px;">
            Ver Documento
          </a>
        </p>
        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 14px;">
          Sistema de Gestión Fonneta
        </p>
      </div>
    `;

    await this.sendEmail({
      to: adminEmail,
      subject: `Nuevo documento de ${providerName} - ${documentType}`,
      html,
      text: `El proveedor ${providerName} ha cargado un nuevo documento (${documentType}). Ver: ${documentUrl}`,
    });
  }

  /**
   * Notificar al proveedor que su factura fue registrada exitosamente
   * Email consolidado con toda la información y documentos asociados
   */
  async sendProviderInvoiceReceived(
    providerEmail: string,
    providerName: string,
    invoiceNumber: string,
    radicado: string,
    invoiceType: 'factura' | 'cuenta_cobro',
    amount: number,
    concept: string,
    documents: { name: string; uploaded: boolean }[]
  ): Promise<void> {
    const tipoDocumento = invoiceType === 'factura' ? 'Factura' : 'Cuenta de Cobro';
    const formattedAmount = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(amount);

    // Lista de documentos adjuntos
    const documentsList = documents
      .filter(d => d.uploaded)
      .map(d => `<li style="margin: 5px 0;">${d.name}</li>`)
      .join('');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Confirmación de Radicación</h2>
        <p>Hola <strong>${providerName}</strong>,</p>
        <p>Tu ${tipoDocumento.toLowerCase()} ha sido radicada exitosamente en nuestro sistema.</p>

        <div style="background-color: #dbeafe; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #2563eb;">
          <p style="margin: 0 0 10px 0; font-size: 18px; font-weight: bold; color: #1e40af;">
            Número de Radicado: ${radicado}
          </p>
          <p style="margin: 0; color: #1e40af; font-size: 14px;">
            Guarda este número para futuras consultas
          </p>
        </div>

        <h3 style="color: #374151; margin-top: 25px;">Información del Documento</h3>
        <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Tipo:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${tipoDocumento}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Número:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${invoiceNumber}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Monto:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${formattedAmount}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Concepto:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">${concept}</td>
          </tr>
        </table>

        <h3 style="color: #374151; margin-top: 25px;">Documentos Adjuntos</h3>
        <ul style="list-style: none; padding: 0; margin: 10px 0; color: #059669;">
          ${documentsList}
        </ul>

        <div style="background-color: #fef3c7; padding: 15px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0; color: #92400e; font-size: 14px;">
            <strong>Estado:</strong> En revisión por el equipo administrativo.
            Te notificaremos cuando haya actualizaciones.
          </p>
        </div>

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Este es un mensaje automático de Fonneta. Por favor no respondas a este correo.
        </p>
      </div>
    `;

    await this.sendEmail({
      to: providerEmail,
      replyTo: 'administrativo@fonneta.com',
      subject: `Radicado ${radicado} - ${tipoDocumento} ${invoiceNumber} recibida`,
      html,
      text: `Hola ${providerName}, tu ${tipoDocumento.toLowerCase()} ${invoiceNumber} ha sido radicada exitosamente. Número de radicado: ${radicado}. Monto: ${formattedAmount}.`,
    });
  }

  /**
   * Notificar al admin sobre nueva factura radicada
   */
  async sendAdminInvoiceReview(
    providerName: string,
    invoiceNumber: string,
    radicado: string,
    invoiceType: 'factura' | 'cuenta_cobro',
    amount: number,
    concept: string,
    documents: { name: string; uploaded: boolean }[]
  ): Promise<void> {
    const adminEmail = process.env.ADMIN_EMAIL || this.fromEmail;
    const tipoDocumento = invoiceType === 'factura' ? 'Factura' : 'Cuenta de Cobro';
    const formattedAmount = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(amount);

    const documentsList = documents
      .filter(d => d.uploaded)
      .map(d => `<li style="margin: 5px 0;">${d.name}</li>`)
      .join('');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #dc2626;">Nueva ${tipoDocumento} Radicada</h2>
        <p>El proveedor <strong>${providerName}</strong> ha radicado un nuevo documento para revisión.</p>

        <div style="background-color: #fee2e2; padding: 15px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #dc2626;">
          <p style="margin: 0; font-size: 18px; font-weight: bold; color: #991b1b;">
            Radicado: ${radicado}
          </p>
        </div>

        <h3 style="color: #374151;">Detalles</h3>
        <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280; width: 40%;">Proveedor:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${providerName}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Tipo:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">${tipoDocumento}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Número:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">${invoiceNumber}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Monto:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold; color: #059669;">${formattedAmount}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Concepto:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb;">${concept}</td>
          </tr>
        </table>

        <h3 style="color: #374151; margin-top: 20px;">Documentos Adjuntos</h3>
        <ul style="list-style: none; padding: 0; margin: 10px 0; color: #059669;">
          ${documentsList}
        </ul>

        <p style="margin-top: 20px;">
          <a href="${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/dashboard/providers/invoices"
             style="display: inline-block; background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">
            Revisar en el Sistema
          </a>
        </p>

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Sistema de Gestión Fonneta
        </p>
      </div>
    `;

    await this.sendEmail({
      to: adminEmail,
      subject: `[RADICADO ${radicado}] Nueva ${tipoDocumento} de ${providerName}`,
      html,
      text: `Nueva ${tipoDocumento.toLowerCase()} radicada. Radicado: ${radicado}. Proveedor: ${providerName}. Número: ${invoiceNumber}. Monto: ${formattedAmount}.`,
    });
  }

  /**
   * Notificar al proveedor sobre cambio de estado en su factura
   */
  async sendProviderInvoiceStatusChange(
    providerEmail: string,
    providerName: string,
    invoiceNumber: string,
    radicado: string,
    newStatus: string,
    adminNotes?: string
  ): Promise<void> {
    // Determinar color y mensaje según el estado
    const statusConfig: Record<string, { color: string; bgColor: string; message: string }> = {
      'Pendiente': {
        color: '#ca8a04',
        bgColor: '#fef9c3',
        message: 'Tu documento está pendiente de revisión.'
      },
      'En Revisión': {
        color: '#2563eb',
        bgColor: '#dbeafe',
        message: 'Tu documento está siendo revisado por nuestro equipo.'
      },
      'Aprobado': {
        color: '#16a34a',
        bgColor: '#dcfce7',
        message: 'Tu documento ha sido aprobado. Procederemos con el pago según los términos acordados.'
      },
      'Pagado': {
        color: '#059669',
        bgColor: '#d1fae5',
        message: 'El pago de tu factura ha sido procesado exitosamente.'
      },
      'Rechazado': {
        color: '#dc2626',
        bgColor: '#fee2e2',
        message: 'Tu documento ha sido rechazado. Por favor revisa los comentarios del administrador.'
      },
      'Devuelto': {
        color: '#ea580c',
        bgColor: '#ffedd5',
        message: 'Tu documento ha sido devuelto para corrección. Por favor revisa los comentarios y realiza las correcciones necesarias.'
      }
    };

    const config = statusConfig[newStatus] || {
      color: '#6b7280',
      bgColor: '#f3f4f6',
      message: 'El estado de tu documento ha sido actualizado.'
    };

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1f2937;">Actualización de Estado</h2>
        <p>Hola <strong>${providerName}</strong>,</p>
        <p>Te informamos que el estado de tu documento ha sido actualizado:</p>

        <div style="background-color: ${config.bgColor}; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid ${config.color};">
          <p style="margin: 0 0 10px 0; font-size: 18px; font-weight: bold; color: ${config.color};">
            Estado: ${newStatus}
          </p>
          <p style="margin: 0; color: #374151;">
            ${config.message}
          </p>
        </div>

        <h3 style="color: #374151; margin-top: 25px;">Información del Documento</h3>
        <table style="width: 100%; border-collapse: collapse; margin: 10px 0;">
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Radicado:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${radicado}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; color: #6b7280;">Número:</td>
            <td style="padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-weight: bold;">${invoiceNumber}</td>
          </tr>
        </table>

        ${adminNotes ? `
        <div style="background-color: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">
          <p style="margin: 0 0 10px 0; font-weight: bold; color: #374151;">
            Comentarios del Administrador:
          </p>
          <p style="margin: 0; color: #4b5563;">
            ${adminNotes}
          </p>
        </div>
        ` : ''}

        ${newStatus === 'Devuelto' ? `
        <p style="margin-top: 20px;">
          <a href="${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/portal/invoices"
             style="display: inline-block; background-color: #ea580c; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px;">
            Ir a Mis Facturas
          </a>
        </p>
        ` : ''}

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Este es un mensaje automático de Fonneta. Por favor no respondas a este correo.
        </p>
      </div>
    `;

    await this.sendEmail({
      to: providerEmail,
      replyTo: 'administrativo@fonneta.com',
      subject: `[${radicado}] Tu factura ${invoiceNumber} cambió a estado: ${newStatus}`,
      html,
      text: `Hola ${providerName}, el estado de tu factura ${invoiceNumber} (Radicado: ${radicado}) ha cambiado a: ${newStatus}.${adminNotes ? ` Comentarios: ${adminNotes}` : ''}`,
    });
  }

  /**
   * Enviar enlace de recuperación de contraseña a un proveedor
   */
  async sendPasswordResetProvider(
    providerEmail: string,
    providerName: string,
    resetLink: string
  ): Promise<void> {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Recuperación de Contraseña</h2>
        <p>Hola <strong>${providerName}</strong>,</p>
        <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta en el portal de Fonneta.</p>
        <p>Haz clic en el siguiente botón para crear una nueva contraseña:</p>
        <p style="margin: 30px 0;">
          <a href="${resetLink}"
             style="display: inline-block; background-color: #2563eb; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">
            Restablecer Contraseña
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">
          Si no solicitaste este cambio, puedes ignorar este correo. El enlace expira en 1 hora.
        </p>
        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #9ca3af; font-size: 12px;">
          Este es un mensaje automático de Fonneta. Por favor no respondas a este correo.
        </p>
      </div>
    `;

    await this.sendEmail({
      to: providerEmail,
      subject: 'Recuperación de contraseña - Portal Fonneta',
      html,
      text: `Hola ${providerName}, haz clic en el siguiente enlace para restablecer tu contraseña: ${resetLink}. El enlace expira en 1 hora.`,
    });
  }

  /**
   * Enviar enlace de activación a un proveedor ya registrado que aún no tenía acceso al portal
   */
  async sendAccessActivationProvider(
    providerEmail: string,
    providerName: string,
    activationLink: string
  ): Promise<void> {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2563eb;">Activa tu acceso al portal Fonneta</h2>
        <p>Hola <strong>${providerName}</strong>,</p>
        <p>Ya estás registrado como proveedor de Fonneta Comunicaciones, pero todavía no tenías una contraseña para ingresar al portal.</p>
        <p>Haz clic en el siguiente botón para crear tu contraseña y activar tu acceso:</p>
        <p style="margin: 30px 0;">
          <a href="${activationLink}"
             style="display: inline-block; background-color: #2563eb; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px;">
            Crear mi contraseña
          </a>
        </p>
        <p style="color: #6b7280; font-size: 14px;">
          El enlace expira en 1 hora. Si vence, vuelve a solicitar la recuperación de contraseña desde la página de ingreso con este mismo correo.
        </p>
        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #9ca3af; font-size: 12px;">
          Este es un mensaje automático de Fonneta. Si tienes dudas escribe a administrativo@fonneta.com.
        </p>
      </div>
    `;

    await this.sendEmail({
      to: providerEmail,
      replyTo: 'administrativo@fonneta.com',
      subject: 'Activa tu acceso al portal Fonneta',
      html,
      text: `Hola ${providerName}, ya estás registrado como proveedor de Fonneta Comunicaciones pero aún no tenías contraseña para el portal. Crea tu contraseña con este enlace: ${activationLink}. El enlace expira en 1 hora. Si vence, solicita la recuperación de contraseña con este mismo correo. Dudas: administrativo@fonneta.com`,
    });
  }

  /**
   * Enviar orden de compra al proveedor
   */
  async sendPurchaseOrder(
    recipientEmail: string,
    recipientName: string,
    poNumber: string,
    total: number,
    documentUrl?: string,
    attachments?: EmailAttachment[],
    ccEmail?: string
  ): Promise<void> {
    const formattedTotal = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(total);

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: #1d4ed8;">Orden de Compra ${poNumber}</h2>
        <p>Estimado(a) <strong>${recipientName}</strong>,</p>
        <p>Le informamos que Fonneta Comunicaciones S.A.S. ha emitido la siguiente orden de compra a su nombre:</p>

        <div style="background-color: #dbeafe; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #1d4ed8;">
          <p style="margin: 0 0 10px 0; font-size: 18px; font-weight: bold; color: #1e40af;">
            OC: ${poNumber}
          </p>
          <p style="margin: 0; font-size: 16px; color: #1e40af;">
            Total: ${formattedTotal}
          </p>
        </div>

        <p style="margin-top: 16px; font-size: 14px; color: #374151;">
          Encontrará la orden de compra adjunta a este correo en formato PDF.
        </p>

        ${documentUrl ? `
        <p>
          <a href="${documentUrl}"
             style="display: inline-block; background-color: #1d4ed8; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin-top: 10px;">
            Ver en Google Drive
          </a>
        </p>
        ` : ''}

        <p style="margin-top: 20px;">Por favor confirme la recepción de esta orden respondiendo a este correo.</p>

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Fonneta Comunicaciones S.A.S. &middot; NIT 901.362.051-7<br>
          Carrera 6 #123A-74, Bogotá D.C. &middot; Cel: 318 254 4377
        </p>
      </div>
    `;

    const textAlternative = `Estimado(a) ${recipientName},

Fonneta Comunicaciones S.A.S. ha emitido la Orden de Compra ${poNumber} a su nombre por un valor total de ${formattedTotal}.

Encontrará la orden de compra adjunta a este correo en formato PDF.
${documentUrl ? `También puede verla en Google Drive: ${documentUrl}\n` : ''}
Por favor confirme la recepción de esta orden de compra respondiendo a este correo.

Cordialmente,
Fonneta Comunicaciones S.A.S.
NIT 901.362.051-7
Carrera 6 #123A-74, Bogotá D.C.
Cel: 318 254 4377`;

    await this.sendEmail({
      to: recipientEmail,
      ...(ccEmail ? { cc: ccEmail } : {}),
      replyTo: 'administrativo@fonneta.com',
      subject: `Orden de Compra ${poNumber} - Fonneta Comunicaciones`,
      html,
      text: textAlternative,
      attachments,
    });
  }

  /**
   * Enviar cotización / propuesta comercial al cliente
   */
  async sendQuote(
    recipientEmail: string,
    recipientName: string,
    quoteNumber: string,
    total: number,
    documentUrl?: string,
    attachments?: EmailAttachment[],
    ccEmail?: string,
    isOrdenProduccion?: boolean,
    hideTotals?: boolean,
    ivaPorcentaje?: number
  ): Promise<void> {
    const formattedTotal = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(total);
    const preTaxNote = `Precios unitarios antes de IVA${ivaPorcentaje ? ` (${ivaPorcentaje}%)` : ''}. Revise el detalle de cada opción en el PDF adjunto.`;

    const docLabel = isOrdenProduccion ? 'Orden de Producción' : 'Propuesta Comercial';
    const introSentence = isOrdenProduccion
      ? 'Hemos preparado la siguiente orden de producción para usted. Este documento formaliza el compromiso de compra previo a la generación de la factura o cuenta de cobro correspondiente:'
      : 'Hemos preparado la siguiente propuesta comercial para usted, de acuerdo con su interés en nuestros servicios:';
    const closingSentence = isOrdenProduccion
      ? 'Le solicitamos confirmar por escrito la aceptación de este documento para dar inicio al proceso de producción. No dude en responder este correo con cualquier duda.'
      : 'Quedamos atentos a sus comentarios para avanzar. No dude en responder este correo con cualquier duda.';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: #111827;">${docLabel} ${quoteNumber}</h2>
        <p>Estimado(a) <strong>${recipientName}</strong>,</p>
        <p>${introSentence}</p>

        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #111827;">
          <p style="margin: 0 0 10px 0; font-size: 18px; font-weight: bold; color: #111827;">
            ${docLabel}: ${quoteNumber}
          </p>
          ${hideTotals
            ? `<p style="margin: 0; font-size: 14px; color: #6b7280; font-style: italic;">${preTaxNote}</p>`
            : `<p style="margin: 0; font-size: 16px; color: #111827;">Valor total: ${formattedTotal}</p>`}
        </div>

        <p style="margin-top: 16px; font-size: 14px; color: #374151;">
          Encontrará el detalle completo adjunto a este correo en formato PDF.
        </p>

        ${documentUrl ? `
        <p>
          <a href="${documentUrl}"
             style="display: inline-block; background-color: #111827; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin-top: 10px;">
            Ver en Google Drive
          </a>
        </p>
        ` : ''}

        <p style="margin-top: 20px;">${closingSentence}</p>

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Fonneta Comunicaciones S.A.S. &middot; NIT 901.362.051-7<br>
          Carrera 6 #123A-74, Bogotá D.C. &middot; Cel: +57 311 2487439
        </p>
      </div>
    `;

    const textAlternative = `Estimado(a) ${recipientName},

${introSentence}

${docLabel}: ${quoteNumber}${hideTotals ? ` — ${preTaxNote}` : `, por un valor total de ${formattedTotal}.`}

Encontrará el detalle completo adjunto a este correo en formato PDF.
${documentUrl ? `También puede verla en Google Drive: ${documentUrl}\n` : ''}
${closingSentence}

Cordialmente,
Fonneta Comunicaciones S.A.S.
NIT 901.362.051-7
Carrera 6 #123A-74, Bogotá D.C.
Cel: +57 311 2487439`;

    await this.sendEmail({
      to: recipientEmail,
      ...(ccEmail ? { cc: ccEmail } : {}),
      replyTo: 'administrativo@fonneta.com',
      subject: `${docLabel} ${quoteNumber} - Fonneta Comunicaciones`,
      html,
      text: textAlternative,
      attachments,
    });
  }

  /**
   * Recordatorio amable de pago de factura a un cliente (Cuentas por Cobrar).
   * `tipo` ajusta el tono: próximo a vencer, vence hoy, o vencida.
   */
  async sendCxcPaymentReminder(params: {
    recipientEmail: string | string[];
    recipientName: string;
    invoiceNumber: string;
    descripcion?: string;
    numeroOc?: string;
    saldo: number;
    fechaCobro: string; // YYYY-MM-DD
    tipo: 'previo_5d' | 'vencimiento' | 'vencida_8d';
    // Días con signo respecto a la fecha de cobro: positivo = faltan días,
    // 0 = vence hoy, negativo = días de mora. Determina el texto del correo.
    diasRelativos: number;
    ccEmail?: string;
  }): Promise<void> {
    const { recipientEmail, recipientName, invoiceNumber, descripcion, numeroOc, saldo, fechaCobro, tipo, diasRelativos, ccEmail } = params;
    const SOPORTE_EMAIL = 'administrativo@fonneta.com';
    const SOPORTE_TEL = '+57 311 248 7439';

    const fmtMoney = new Intl.NumberFormat('es-CO', {
      style: 'currency', currency: 'COP', maximumFractionDigits: 0,
    }).format(saldo);

    const [y, m, d] = fechaCobro.split('-');
    const fechaLegible = d && m && y ? `${d}/${m}/${y}` : fechaCobro;
    const plural = (n: number) => (Math.abs(n) === 1 ? 'día' : 'días');

    // Resaltado ámbar: destaca fecha y días sin usar el rojo alarmante.
    const resaltar = (texto: string) =>
      `<strong style="background-color: #fef3c7; color: #92400e; padding: 1px 6px; border-radius: 4px;">${texto}</strong>`;
    const dias = Math.abs(diasRelativos);
    const diasTexto = `${dias} ${plural(dias)}`;
    // El día del vencimiento no hay días que contar.
    const etiquetaDias = diasRelativos < 0 ? 'Días de mora' : diasRelativos > 0 ? 'Días para el pago' : null;

    let intro: string;
    const subject = `Recordatorio de su factura ${invoiceNumber} - Fonneta Comunicaciones`;
    if (tipo === 'previo_5d') {
      intro = `Le recordamos de manera cordial que la siguiente factura tiene fecha de pago el ${resaltar(fechaLegible)} (en ${resaltar(diasTexto)}). Agradecemos tener presente esta fecha para su oportuno pago.`;
    } else if (tipo === 'vencimiento') {
      intro = diasRelativos === 0
        ? `Le recordamos amablemente que la siguiente factura tiene como fecha de pago el día de hoy, ${resaltar(fechaLegible)}. Agradecemos gestionar su pago a la mayor brevedad.`
        : `Le recordamos amablemente que la siguiente factura venció el ${resaltar(fechaLegible)}, hace ${resaltar(diasTexto)}. Agradecemos gestionar su pago a la mayor brevedad.`;
    } else {
      intro = `Nos permitimos recordarle de manera respetuosa que la siguiente factura se encuentra pendiente de pago desde hace ${resaltar(diasTexto)} (fecha de pago: ${resaltar(fechaLegible)}). Si ya realizó el pago, le agradecemos hacer caso omiso a este mensaje.`;
    }

    // Encabezado con color corporativo fijo (evita el rojo alarmante que los
    // filtros anti-fraude asocian a correos de cobranza sospechosos).
    const headingColor = '#1e3a5f';
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1f2937;">
        <h2 style="color: ${headingColor}; margin-bottom: 4px;">Recordatorio de Pago de Factura</h2>
        <p style="margin: 0 0 16px 0; font-size: 13px; font-weight: bold; color: #374151;">FONNETA COMUNICACIONES S.A.S.</p>
        <p>Estimado(a) <strong>${recipientName}</strong>,</p>
        <p>${intro}</p>

        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid ${headingColor};">
          <p style="margin: 0 0 8px 0; font-size: 14px; color: #374151;">Factura: <strong>${invoiceNumber}</strong></p>
          ${numeroOc ? `<p style="margin: 0 0 8px 0; font-size: 14px; color: #374151;">Orden de compra: <strong>${numeroOc}</strong></p>` : ''}
          ${descripcion ? `<p style="margin: 0 0 8px 0; font-size: 14px; color: #374151;">Descripción: <strong>${escapeHtml(descripcion)}</strong></p>` : ''}
          <p style="margin: 0 0 8px 0; font-size: 15px; color: #374151;">Fecha de pago: ${resaltar(fechaLegible)}</p>
          ${etiquetaDias ? `<p style="margin: 0 0 8px 0; font-size: 15px; color: #374151;">${etiquetaDias}: ${resaltar(diasTexto)}</p>` : ''}
          <p style="margin: 0; font-size: 16px; font-weight: bold; color: ${headingColor};">Saldo pendiente: ${fmtMoney}</p>
        </div>

        <p style="font-size: 14px; color: #374151;">
          Para compartir el soporte de pago, escríbanos a <strong>${SOPORTE_EMAIL}</strong>. Para cualquier duda, comuníquese al <strong>${SOPORTE_TEL}</strong>.
        </p>
        <p style="font-size: 13px; color: #6b7280; font-style: italic;">
          Este es un correo automático, por favor no responda a este mensaje.
        </p>
        <p style="font-size: 14px; color: #374151;">Agradecemos su atención y confianza.</p>

        <hr style="border: 1px solid #e5e7eb; margin: 20px 0;">
        <p style="color: #6b7280; font-size: 12px;">
          Fonneta Comunicaciones S.A.S. &middot; NIT 901.362.051-7<br>
          Carrera 6 #123A-74, Bogotá D.C. &middot; Cel: 318 254 4377
        </p>
      </div>
    `;

    const introText = intro.replace(/<[^>]+>/g, '');
    const textAlternative = `Recordatorio de Pago de Factura — FONNETA COMUNICACIONES S.A.S.

Estimado(a) ${recipientName},

${introText}

Factura: ${invoiceNumber}
${numeroOc ? `Orden de compra: ${numeroOc}\n` : ''}${descripcion ? `Descripción: ${descripcion}\n` : ''}Fecha de pago: ${fechaLegible}
${etiquetaDias ? `${etiquetaDias}: ${diasTexto}\n` : ''}Saldo pendiente: ${fmtMoney}

Para compartir el soporte de pago, escríbanos a ${SOPORTE_EMAIL}. Para cualquier duda, comuníquese al ${SOPORTE_TEL}.
Este es un correo automático, por favor no responda a este mensaje.

Agradecemos su atención y confianza.
Fonneta Comunicaciones S.A.S.
NIT 901.362.051-7
Carrera 6 #123A-74, Bogotá D.C.`;

    await this.sendEmail({
      to: recipientEmail,
      ...(ccEmail ? { cc: ccEmail } : {}),
      replyTo: SOPORTE_EMAIL,
      subject,
      html,
      text: textAlternative,
    });
  }

}

// Singleton instance
let emailServiceInstance: EmailService | null = null;

export function getEmailService(): EmailService {
  if (!emailServiceInstance) {
    emailServiceInstance = new EmailService();
  }
  return emailServiceInstance;
}
