require "rails_helper"

RSpec.describe "Gestión de claves de API" do
  let(:world) { build_access_world }
  let(:organization) { world.organization }
  let(:owner) { user_with_role("org_owner", world) }
  let(:root) { "/api/v1/organizations/#{organization.id}/api_keys" }
  let(:attributes) { { name: "Sitio web", scopes: [ "read:appointments" ] } }

  def session_for(user) = sign_in(user)
  def data = response.parsed_body["data"]
  def stored_rows(table) = with_tenant(organization) { ApplicationRecord.connection.select_value("SELECT count(*) FROM #{table}") }

  def create_key(session, params: attributes, headers: {}) = post(root, params:, headers: session.csrf_headers.merge(headers), as: :json)

  def every_route(session, id)
    [
      -> { get root },
      -> { create_key(session) },
      -> { post "#{root}/#{id}/rotation", headers: session.csrf_headers, as: :json },
      -> { delete "#{root}/#{id}", headers: session.csrf_headers, as: :json }
    ].map { |request| request.call && response.status }
  end

  it "el dueño crea una clave y recibe el token una vez, sin caché" do
    session = session_for(owner)

    create_key(session)

    expect(response).to have_http_status(:created)
    expect(data).to include("name" => "Sitio web", "scopes" => [ "read:appointments" ], "rotatable" => true, "created_by_name" => owner.full_name)
    expect(data["token"]).to start_with(data["prefix"])
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "el administrador también puede" do
    create_key(session_for(user_with_role("org_admin", world)))

    expect(response).to have_http_status(:created)
  end

  it "los demás roles reciben 403 en las cuatro rutas" do
    users = [
      user_with_role("company_manager", world, company: world.company_a),
      user_with_role("branch_manager", world, branch: world.branch_a1),
      user_with_role("receptionist", world, branch: world.branch_a1),
      user_with_role("professional", world, branch: world.branch_a1)
    ]
    key = create_in(organization, :api_key)

    statuses = users.map { |user| every_route(session_for(user), key.id) }

    expect(statuses).to all(eq([ 403, 403, 403, 403 ]))
  end

  it "el modo soporte no puede ni listarlas" do
    staff = create(:platform_staff, :enrolled)
    support = enter_support(self, sign_in_staff(staff), organization.id)
    create_in(organization, :api_key)

    support.browser.get root, headers: support.headers

    expect(support.browser.response).to have_http_status(:unauthorized)
  end

  it "lista las activas, primero las que no se apagan, sin token ni huella" do
    session = session_for(owner)
    ending = create_in(organization, :api_key, name: "Anterior", expires_at: 5.days.from_now, created_at: 1.minute.ago)
    current = create_in(organization, :api_key, name: "Actual", created_at: 1.hour.ago)
    create_in(organization, :api_key, revoked_at: Time.current)

    get root

    expect(data.pluck("id")).to eq([ current.id, ending.id ])
    expect(data.pluck("rotatable")).to eq([ false, false ])
    expect(response.body).not_to include("token", current.token_digest, ending.token_digest)
  end

  it "la única clave activa es la que se puede rotar" do
    session = session_for(owner)
    create_key(session)
    id = data["id"]

    post "#{root}/#{id}/rotation", headers: session.csrf_headers, as: :json

    expect(response).to have_http_status(:created)
    expect(data["token"]).to start_with("cb_live_")
    expect(data["id"]).not_to eq(id)
  end

  it "responde 409 al pasar el tope y al rotar con dos activas" do
    session = session_for(owner)
    2.times { create_key(session) }
    id = data["id"]

    create_key(session)
    expect([ response.status, response.parsed_body["code"] ]).to eq([ 409, "api_key.limit_reached" ])

    post "#{root}/#{id}/rotation", headers: session.csrf_headers, as: :json
    expect([ response.status, response.parsed_body["code"] ]).to eq([ 409, "api_key.not_rotatable" ])
  end

  it "responde 422 sin 2FA activo" do
    session = session_for(owner)
    Identity::UserTotpCredential.where(user_id: owner.id).delete_all

    create_key(session)

    expect([ response.status, response.parsed_body["code"] ]).to eq([ 422, "auth.totp_not_enrolled" ])
  end

  it "responde 422 en scopes con una lista vacía, desconocida o que escribe sin leer" do
    session = session_for(owner)

    answers = [ [], [ "read:billing" ], [ "write:appointments" ], nil ].map do |scopes|
      create_key(session, params: { name: "x", scopes: }.compact)
      [ response.status, response.parsed_body["errors"]&.pluck("field") ]
    end

    expect(answers).to all(eq([ 422, [ "scopes" ] ]))
  end

  it "rechaza scopes que no son una lista de textos" do
    create_key(session_for(owner), params: { name: "x", scopes: "read:appointments" })

    expect(response).to have_http_status(:bad_request)
  end

  it "revoca con 204 y la clave de otra organización es un 404" do
    session = session_for(owner)
    mine = create_in(organization, :api_key)
    foreign = create_in(create(:organization), :api_key)

    delete "#{root}/#{foreign.id}", headers: session.csrf_headers, as: :json
    expect(response).to have_http_status(:not_found)

    delete "#{root}/#{mine.id}", headers: session.csrf_headers, as: :json
    expect(response).to have_http_status(:no_content)
  end

  it "no guarda la respuesta con el token aunque se mande Idempotency-Key" do
    create_key(session_for(owner), headers: { "Idempotency-Key" => SecureRandom.uuid })

    expect(response).to have_http_status(:created)
    expect(stored_rows("idempotency_keys")).to eq(0)
  end

  it "exige el token CSRF" do
    session_for(owner)

    post root, params: attributes, as: :json

    expect(response).to have_http_status(:forbidden)
  end

  it "el listado de dos claves hace las mismas consultas que el de una" do
    session_for(owner)
    create_in(organization, :api_key)
    get root # the first request of the day also records that the person used the panel
    one = queries_of { get root }
    create_in(organization, :api_key)

    expect(queries_of { get root }.size).to eq(one.size)
  end

  def queries_of(&)
    queries = []
    subscriber = ->(*, payload) { queries << payload[:sql] unless payload[:name] == "SCHEMA" || payload[:cached] }
    ActiveSupport::Notifications.subscribed(subscriber, "sql.active_record", &)
    queries
  end
end
