module Api
  module Platform
    module Backoffice
      class OrganizationsController < ::Api::Platform::BaseController
        SIGNUP_FIELDS = {
          "organization" => %w[name legal_name baseline_no_show_percent],
          "company" => %w[name slug business_type currency],
          "branch" => %w[name address phone_e164 time_zone]
        }.freeze

        OWNER_FIELDS = %w[full_name email].freeze
        # The only signup field that is not text.
        INTEGER_FIELDS = %w[baseline_no_show_percent].freeze

        def index
          status = text_filter(:status)
          raise ActionController::BadRequest, "status debe ser active o suspended" if status && ::Backoffice::OrganizationDirectory::STATUSES.exclude?(status)

          invitation = text_filter(:owner_invitation)
          raise ActionController::BadRequest, "owner_invitation debe ser unaccepted" if invitation && invitation != "unaccepted"

          rows, page = ::Backoffice::OrganizationDirectory.page(query: text_filter(:q), status:, unaccepted_owner: !invitation.nil?, after: params[:after])
          render json: { data: rows, page: }
        end

        def show = render_organization(params[:id])

        def create
          result = ::Tenancy::ProvisionOrganization.call(**signup_params, extras: owner_extras)
          render_organization(result.organization.id, status: :created)
        end

        private

        def render_organization(id, status: :ok)
          render json: { data: ::Backoffice::OrganizationDirectory.find!(id) }, status:
        end

        def text_filter(name)
          value = params[name]
          raise ActionController::BadRequest, "#{name} debe ser texto" unless value.nil? || (value.is_a?(String) && value.valid_encoding? && value.exclude?("\u0000"))

          value&.strip.presence
        end

        # { organization:, company:, branch: } with only the known text fields; anything else is a 400, never ignored.
        def signup_params
          SIGNUP_FIELDS.to_h do |section, fields|
            values = section_params(section, fields)
            raise ActionController::ParameterMissing, section unless values

            [ section.to_sym, values ]
          end
        end

        # The owner is invited, never created: without the section the organization is born with neither.
        def owner_extras
          return {} unless request.request_parameters.key?("owner")

          owner = section_params("owner", OWNER_FIELDS)
          raise ActionController::BadRequest, "owner debe ser un objeto" unless owner

          { owner_invitation: { email: owner[:email], full_name: owner[:full_name], operator_id: Current.principal.id } }
        end

        def section_params(section, fields)
          values = request.request_parameters[section]
          return unless values.is_a?(Hash)

          unknown = values.keys - fields
          invalid = values.reject { |name, value| value.nil? || signup_value?(name, value) }.keys
          raise ActionController::BadRequest, "Campos inválidos en #{section}: #{(unknown | invalid).join(', ')}" if unknown.any? || invalid.any?

          values.symbolize_keys
        end

        def signup_value?(name, value)
          return value.is_a?(Integer) if INTEGER_FIELDS.include?(name)

          value.is_a?(String) && value.valid_encoding? && value.exclude?("\u0000")
        end
      end
    end
  end
end
