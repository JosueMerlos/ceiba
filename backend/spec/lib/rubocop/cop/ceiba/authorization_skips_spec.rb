require "rails_helper"
require "rubocop"
require "rubocop/rspec/support"
require "rubocop/cop/ceiba/authorization_skips"

# The ONLY way not to authorize an action is skip_authorization!(reason:, only:) (it lands in the route spec's
# allowlist). Skipping the verifications any other way opens an untraceable hole.
RSpec.describe RuboCop::Cop::Ceiba::AuthorizationSkips, :config do
  let(:ruby_version) { 3.4 }
  let(:cop_config) { { "Include" => [ "packs/*/*/app/controllers/**/*.rb" ] } }
  let(:path) { "packs/modules/appointments/app/controllers/api/v1/appointments/bookings_controller.rb" }

  def flagged(body) = inspect_source("class BookingsController < Api::BaseController\n#{body}\nend\n", path).map { |offense| offense.location.source }

  it "acepta skip_authorization! con motivo" do
    expect(flagged('  skip_authorization! reason: "es una sonda", only: :show')).to be_empty
  end

  it "rechaza skip_after_action de las verificaciones de Pundit" do
    expect(flagged("  skip_after_action :verify_authorized\n  skip_after_action :verify_policy_scoped, only: :index")).to eq(
      [ "skip_after_action :verify_authorized", "skip_after_action :verify_policy_scoped, only: :index" ]
    )
  end

  it "rechaza skip_authorization y skip_policy_scope dentro de una acción" do
    expect(flagged("  def show\n    skip_authorization\n    skip_policy_scope\n  end")).to eq([ "skip_authorization", "skip_policy_scope" ])
  end

  it "rechaza saltarse las verificaciones con skip_callback o redefiniéndolas" do
    expect(flagged("  skip_callback :process_action, :after, :verify_authorized\n  def verify_authorized = true")).to eq(
      [ "skip_callback :process_action, :after, :verify_authorized", "verify_authorized" ]
    )
  end

  it "rechaza asignar @_pundit_* y redefinir las verificaciones con define_method o alias" do
    expect(flagged("  def show\n    @_pundit_policy_authorized = true\n    @_pundit_policy_scoped = true\n  end\n  define_method(:verify_authorized) { }\n  alias_method :verify_collection_scoped, :foo\n  undef_method :verify_policy_scoped")).to eq(
      [ "@_pundit_policy_authorized = true", "@_pundit_policy_scoped = true", "define_method(:verify_authorized)",
        "alias_method :verify_collection_scoped, :foo", "undef_method :verify_policy_scoped" ]
    )
  end

  it "rechaza instance_variable_set sobre las marcas de Pundit" do
    expect(flagged("  def show = instance_variable_set(:@_pundit_policy_authorized, true)")).to eq([ "instance_variable_set(:@_pundit_policy_authorized, true)" ])
  end

  # Api::Platform controllers are authenticated by their own callbacks, declared with platform_auth_endpoint!.
  it "rechaza saltarse o redefinir los filtros de autenticación de plataforma" do
    expect(flagged("  skip_before_action :authenticate_staff\n  skip_before_action :verify_platform_origin, only: :show\n  def verify_platform_csrf = true")).to eq(
      [ "skip_before_action :authenticate_staff", "skip_before_action :verify_platform_origin, only: :show", "verify_platform_csrf" ]
    )
  end

  it "no toca otros skip_after_action" do
    expect(flagged("  skip_after_action :otra_cosa")).to be_empty
  end
end
