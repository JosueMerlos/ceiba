require "rails_helper"

# AUTHORIZATION is deny by default too. This spec walks ALL the router's routes (not a controller list): every action of
# an API controller authorizes (verify_authorized) except those in this allowlist, which are written, reasoned security
# decisions. A new action that skips the verification breaks here.
RSpec.describe "Autorización obligatoria por defecto (allowlist de skip_authorization!)" do
  # "Controller#action" => why it does not authorize a resource. Adding an entry is a security decision: reviewed in the PR.
  let(:allowlist) do
    {
      "Api::V1::Backoffice::SupportSessionsController#create" => "canjea el código de traspaso: aún no hay sesión; no toca recursos de la organización",
      "Api::V1::Backoffice::SupportSessionsController#show" => "describe la propia sesión de soporte",
      "Api::V1::Backoffice::SupportSessionsController#destroy" => "cierra la propia sesión de soporte y su grant",
      "Api::V1::Backoffice::SupportContactsController#create" => "la autorización es el grant de soporte: el controlador comprueba platform.customer.read con su principal",
      "Api::V1::Access::InvitationAcceptancesController#show" => "invitación: la autoriza el token del enlace, no una membresía previa",
      "Api::V1::Access::InvitationAcceptancesController#create" => "invitación: la autoriza el token del enlace, no una membresía previa",
      "Api::V1::Access::InvitationAcceptancesController#totp" => "invitación: la autoriza el token del enlace, no una membresía previa",
      "Api::V1::Access::InvitationAcceptancesController#confirm_totp" => "invitación: la autoriza el token del enlace, no una membresía previa",
      "Api::V1::Identity::SecondFactorsController#create" => "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización",
      "Api::V1::Identity::SecondFactorsController#destroy" => "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización",
      "Api::V1::Identity::SecondFactorEnrollmentsController#create" => "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización",
      "Api::V1::Identity::SecondFactorEnrollmentsController#confirm" => "segundo paso del propio ingreso: todavía no hay sesión ni recurso de una organización",
      "Api::V1::Identity::PasswordResetsController#create" => "restablecer la contraseña: la autoriza el token del enlace, no una sesión",
      "Api::V1::Identity::PasswordResetsController#lookup" => "restablecer la contraseña: la autoriza el token del enlace, no una sesión",
      "Api::V1::Identity::PasswordResetsController#confirm" => "restablecer la contraseña: la autoriza el token del enlace, no una sesión",
      "Api::V1::Identity::SessionsController#create" => "login: aún no hay principal ni recurso de una organización",
      "Api::V1::Identity::SessionsController#show" => "devuelve la propia sesión del principal autenticado",
      "Api::V1::Identity::SessionsController#destroy" => "revoca la propia sesión",
      "Api::V1::Identity::SessionsController#destroy_all" => "revoca las propias sesiones",
      "Api::Public::V1::Appointments::ManagedAppointmentsController#show" => "enlace firmado de una sola cita: el principal es el enlace y solo ve esa cita",
      "Api::Public::V1::Appointments::ManagedAvailabilityController#show" => "enlace firmado de una sola cita: solo huecos libres para sus servicios y su sucursal",
      "Api::Public::V1::Appointments::ManagedAppointmentActionsController#cancel" => "enlace firmado de una sola cita: el principal es el enlace y solo cancela esa cita",
      "Api::Public::V1::Appointments::ManagedAppointmentActionsController#enable_reminder" => "enlace firmado enviado al cliente: solo los recordatorios del cliente de esa cita",
      "Api::Public::V1::Appointments::ManagedAppointmentActionsController#disable_reminder" => "enlace firmado enviado al cliente: solo los recordatorios del cliente de esa cita",
      "Api::Public::V1::Appointments::ManagedReschedulesController#create" => "enlace firmado de una sola cita: el principal es el enlace y solo mueve esa cita",
      "Api::Public::V1::Appointments::BookingPagesController#show" => "endpoint anónimo: no hay principal; expone la empresa, su marca, sucursales, servicios y profesionales reservables, sin datos de clientes ni contactos de profesionales",
      "Api::Public::V1::Appointments::AvailabilityController#show" => "endpoint anónimo: no hay principal; solo expone huecos libres (sin PII) de una empresa con la reserva pública activa",
      "Api::Public::V1::Appointments::AppointmentsController#create" => "endpoint anónimo: no hay principal; reserva una cita de una empresa con la reserva pública activa y no devuelve datos del cliente",
      "Api::Public::V1::Tenancy::BrandingsController#show" => "endpoint anónimo: no hay principal; solo expone colores, textos y URLs de imágenes de la marca de una empresa activa",
      "Notifications::Webhooks::WhatsappController#show" => "webhook de Meta: no hay principal; el POST exige la firma HMAC del cuerpo con el app secret y el GET el verify token",
      "Notifications::Webhooks::WhatsappController#create" => "webhook de Meta: no hay principal; el POST exige la firma HMAC del cuerpo con el app secret y el GET el verify token",
      "Api::V1::Identity::TwoFactorController#create" => "el 2FA es de la propia cuenta: exige sesión y la contraseña actual",
      "Api::V1::Identity::TwoFactorController#confirm" => "el 2FA es de la propia cuenta: exige sesión y un código de la app",
      "Api::V1::Modules::MeController#show" => "devuelve el contexto y los permisos del propio principal; el contexto se resuelve con Access.with_context (membership validado)"
    }
  end

  let(:api_actions) do
    Rails.application.routes.routes.filter_map do |route|
      controller = route.defaults[:controller]
      next unless controller

      klass = "#{controller.camelize}Controller".safe_constantize
      [ klass, route.defaults[:action] ] if klass && klass < Api::BaseController
    end.uniq
  end

  def skipped?(klass, action)
    klass.authorization_skips.any? do |skip|
      only = Array(skip[:only]).map(&:to_s)
      except = Array(skip[:except]).map(&:to_s)
      (only.empty? || only.include?(action)) && !except.include?(action)
    end
  end

  it "recorre las rutas reales de la API" do
    expect(api_actions.map { |klass, action| "#{klass.name}##{action}" }).to include("Api::V1::Access::OrganizationsController#index")
  end

  it "las acciones que no autorizan son EXACTAMENTE las de la allowlist" do
    skipped = api_actions.select { |klass, action| skipped?(klass, action) }.map { |klass, action| "#{klass.name}##{action}" }

    expect(skipped).to match_array(allowlist.keys)
  end

  it "cada skip declara un motivo no vacío" do
    reasons = api_actions.flat_map { |klass, _action| klass.authorization_skips.pluck(:reason) }

    expect(reasons).to all(satisfy { |reason| reason.to_s.strip.length > 10 })
  end

  it "la allowlist no tiene entradas obsoletas: cada una es una acción real" do
    existing = api_actions.map { |klass, action| "#{klass.name}##{action}" }

    expect(allowlist.keys - existing).to be_empty
  end

  it "skip_authorization! exige only: o except: (no existe el skip de todo el controlador)" do
    expect { Class.new(Api::BaseController) { skip_authorization!(reason: "motivo suficientemente largo") } }.to raise_error(ArgumentError, /only|except/)
  end
end
